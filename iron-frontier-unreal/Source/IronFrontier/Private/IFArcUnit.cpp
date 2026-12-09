#include "IFArcUnit.h"
#include "AIController.h"
#include "GameFramework/CharacterMovementComponent.h"
#include "Kismet/GameplayStatics.h"
#include "GameFramework/Pawn.h"
#include "IFRaidCharacter.h"
#include "Components/StaticMeshComponent.h"
#include "UObject/ConstructorHelpers.h"
#include "Engine/World.h"

AIFArcUnit::AIFArcUnit()
{
    PrimaryActorTick.bCanEverTick = true;
    GetCharacterMovement()->MaxWalkSpeed = 300.0f;
    GetCharacterMovement()->bOrientRotationToMovement = true;
    GetCharacterMovement()->RotationRate = FRotator(0.0f, 360.0f, 0.0f);
    AIControllerClass = AAIController::StaticClass();
    AutoPossessAI = EAutoPossessAI::PlacedInWorldOrSpawned;

    BlockoutBody = CreateDefaultSubobject<UStaticMeshComponent>(TEXT("BlockoutBody"));
    BlockoutBody->SetupAttachment(GetRootComponent());
    static ConstructorHelpers::FObjectFinder<UStaticMesh> Cube(TEXT("/Engine/BasicShapes/Cube.Cube"));
    if (Cube.Succeeded()) BlockoutBody->SetStaticMesh(Cube.Object);
    BlockoutBody->SetRelativeLocation(FVector(0.0f, 0.0f, 35.0f));
    BlockoutBody->SetRelativeScale3D(FVector(0.8f, 0.8f, 1.1f));
    BlockoutBody->SetCollisionEnabled(ECollisionEnabled::QueryAndPhysics);
    BlockoutBody->SetCollisionResponseToChannel(ECC_Visibility, ECR_Block);
}

void AIFArcUnit::BeginPlay()
{
    Super::BeginPlay();
}

void AIFArcUnit::ConfigureFromArchetype(UIFArcArchetype* Archetype)
{
    if (!Archetype) return;
    ArchetypeData = Archetype;
    ArcRole = Archetype->Role;
    CurrentHealth = Archetype->MaxHealth;
    DetectionRange = Archetype->DetectionRange;
    AttackDamage = Archetype->AttackDamage;
    AttackRange = Archetype->AttackRange;
    AttackInterval = FMath::Max(0.2f, Archetype->AttackInterval);
    PreferredAttackDistance = AttackRange * 0.8f;
    float RoleDamageMultiplier = 1.0f;
    // Role tuning gives each archetype a distinct combat rhythm, preferred distance and damage profile.
    switch (ArcRole)
    {
        case EIFArcRole::Scout: AttackInterval *= 0.8f; PreferredAttackDistance *= 0.65f; RoleDamageMultiplier = 0.7f; break;
        case EIFArcRole::Sniper: AttackInterval *= 1.8f; PreferredAttackDistance *= 1.0f; RoleDamageMultiplier = 1.8f; break;
        case EIFArcRole::Suppression: AttackInterval *= 0.55f; PreferredAttackDistance *= 0.75f; RoleDamageMultiplier = 0.55f; break;
        case EIFArcRole::Heavy: AttackInterval *= 1.7f; PreferredAttackDistance *= 0.55f; RoleDamageMultiplier = 2.2f; break;
        case EIFArcRole::Aerial: PreferredAttackDistance *= 1.15f; RoleDamageMultiplier = 1.15f; break;
        case EIFArcRole::Boss: AttackInterval *= 1.25f; RoleDamageMultiplier = 1.6f; break;
        case EIFArcRole::Assault: RoleDamageMultiplier = 1.0f; break;
        default: break;
    }
    AttackDamage *= RoleDamageMultiplier;
    GetCharacterMovement()->MaxWalkSpeed = Archetype->MoveSpeed;
    if (USkeletalMesh* Machine = Archetype->MachineMesh.LoadSynchronous())
        GetMesh()->SetSkeletalMesh(Machine);
    for (int32 Index = 0; Index < Archetype->MachineMaterials.Num(); ++Index)
        if (UMaterialInterface* Material = Archetype->MachineMaterials[Index].LoadSynchronous())
            GetMesh()->SetMaterial(Index, Material);
}

void AIFArcUnit::Tick(float DeltaSeconds)
{
    Super::Tick(DeltaSeconds);
    AttackCooldown = FMath::Max(0.0f, AttackCooldown - DeltaSeconds);
    UpdateTargeting();
}

void AIFArcUnit::UpdateTargeting()
{
    AIFRaidCharacter* RaidPlayer = Cast<AIFRaidCharacter>(UGameplayStatics::GetPlayerPawn(this, 0));
    UCharacterMovementComponent* Movement = GetCharacterMovement();
    if (!RaidPlayer || RaidPlayer->GetRaidHealth() <= 0.0f || CurrentHealth <= 0.0f)
    {
        Movement->StopMovementImmediately();
        CurrentTarget.Reset();
        return;
    }

    const FVector ToPlayer = RaidPlayer->GetActorLocation() - GetActorLocation();
    const float Distance = ToPlayer.Size();
    if (Distance > DetectionRange)
    {
        CurrentTarget.Reset();
        Movement->StopMovementImmediately();
        return;
    }

    CurrentTarget = RaidPlayer;

    // Trace to the target: walls and arena cover block attacks, but do not erase awareness.
    FCollisionQueryParams TargetParams(SCENE_QUERY_STAT(ARCLineOfSight), true, this);
    FHitResult TargetHit;
    const FVector EyeStart = GetActorLocation() + FVector(0.0f, 0.0f, 55.0f);
    const FVector TargetPoint = RaidPlayer->GetActorLocation() + FVector(0.0f, 0.0f, 45.0f);
    const bool bHitSomething = GetWorld()->LineTraceSingleByChannel(
        TargetHit, EyeStart, TargetPoint, ECC_Visibility, TargetParams);
    const bool bHasLineOfSight = !bHitSomething || TargetHit.GetActor() == RaidPlayer;

    if (Distance <= PreferredAttackDistance && bHasLineOfSight)
    {
        Movement->StopMovementImmediately();
        if (AttackCooldown <= 0.0f)
        {
            // Heavy units commit to a close-range strike; ranged roles can fire from their configured standoff distance.
            const float AppliedDamage = AttackDamage;
            RaidPlayer->ReceiveRaidDamage(AppliedDamage);
            AttackCooldown = AttackInterval;
        }
        return;
    }

    FVector DesiredDirection = ToPlayer.GetSafeNormal2D();
    // Lightweight steering for the generated test arena (not a replacement for NavMesh).
    FCollisionQueryParams AvoidParams(SCENE_QUERY_STAT(ARCAvoidance), true, this);
    AvoidParams.AddIgnoredActor(RaidPlayer);
    const FVector TraceStart = GetActorLocation() + FVector(0.0f, 0.0f, 45.0f);
    const FVector ForwardEnd = TraceStart + DesiredDirection * 260.0f;
    FHitResult ForwardHit;
    const bool bObstacleAhead = GetWorld()->LineTraceSingleByChannel(
        ForwardHit, TraceStart, ForwardEnd, ECC_Visibility, AvoidParams);

    if (bObstacleAhead)
    {
        const FVector LeftDirection = DesiredDirection.RotateAngleAxis(-55.0f, FVector::UpVector);
        const FVector RightDirection = DesiredDirection.RotateAngleAxis(55.0f, FVector::UpVector);
        FHitResult LeftHit;
        FHitResult RightHit;
        const bool bLeftBlocked = GetWorld()->LineTraceSingleByChannel(
            LeftHit, TraceStart, TraceStart + LeftDirection * 300.0f, ECC_Visibility, AvoidParams);
        const bool bRightBlocked = GetWorld()->LineTraceSingleByChannel(
            RightHit, TraceStart, TraceStart + RightDirection * 300.0f, ECC_Visibility, AvoidParams);

        if (bLeftBlocked && !bRightBlocked) DesiredDirection = RightDirection;
        else if (bRightBlocked && !bLeftBlocked) DesiredDirection = LeftDirection;
        else if (bLeftBlocked && bRightBlocked)
        {
            const float LeftClearance = FVector::DistSquared(TraceStart, LeftHit.Location);
            const float RightClearance = FVector::DistSquared(TraceStart, RightHit.Location);
            DesiredDirection = LeftClearance > RightClearance ? LeftDirection : RightDirection;
        }
        else
        {
            // The forward ray may hit a corner; bias toward the side with more open space.
            DesiredDirection = (LeftDirection + RightDirection).GetSafeNormal();
        }
    }

    AddMovementInput(DesiredDirection, 1.0f);
}

void AIFArcUnit::ReceiveRaidDamage(float Damage)
{
    if (Damage <= 0.0f || CurrentHealth <= 0.0f) return;
    CurrentHealth = FMath::Max(0.0f, CurrentHealth - Damage);
    if (CurrentHealth <= 0.0f)
    {
        GetCharacterMovement()->DisableMovement();
        Destroy();
        return;
    }

    // A short directional stagger makes confirmed hits readable in the blockout prototype.
    const APawn* PlayerPawn = UGameplayStatics::GetPlayerPawn(this, 0);
    const FVector AwayFromPlayer = PlayerPawn
        ? (GetActorLocation() - PlayerPawn->GetActorLocation()).GetSafeNormal2D()
        : -GetActorForwardVector();
    LaunchCharacter(AwayFromPlayer * 180.0f + FVector(0.0f, 0.0f, 70.0f), true, true);
}
