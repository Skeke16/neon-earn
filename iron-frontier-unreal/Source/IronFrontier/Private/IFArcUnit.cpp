#include "IFArcUnit.h"
#include "GameFramework/CharacterMovementComponent.h"
#include "Kismet/GameplayStatics.h"
#include "GameFramework/Pawn.h"
#include "IFRaidCharacter.h"
#include "Components/StaticMeshComponent.h"
#include "UObject/ConstructorHelpers.h"

AIFArcUnit::AIFArcUnit()
{
    PrimaryActorTick.bCanEverTick = true;
    GetCharacterMovement()->MaxWalkSpeed = 300.0f;
    GetCharacterMovement()->bOrientRotationToMovement = true;
    GetCharacterMovement()->RotationRate = FRotator(0.0f, 360.0f, 0.0f);
    BlockoutBody = CreateDefaultSubobject<UStaticMeshComponent>(TEXT("BlockoutBody"));
    BlockoutBody->SetupAttachment(GetRootComponent());
    static ConstructorHelpers::FObjectFinder<UStaticMesh> Cube(TEXT("/Engine/BasicShapes/Cube.Cube"));
    if (Cube.Succeeded()) BlockoutBody->SetStaticMesh(Cube.Object);
    BlockoutBody->SetRelativeLocation(FVector(0.0f, 0.0f, 35.0f));
    BlockoutBody->SetRelativeScale3D(FVector(0.8f, 0.8f, 1.1f));
    BlockoutBody->SetCollisionEnabled(ECollisionEnabled::QueryAndPhysics);
    BlockoutBody->SetCollisionResponseToChannel(ECC_Visibility, ECR_Block);
    AutoPossessAI = EAutoPossessAI::PlacedInWorldOrSpawned;
}
void AIFArcUnit::BeginPlay() { Super::BeginPlay(); }
void AIFArcUnit::ConfigureFromArchetype(UIFArcArchetype* Archetype)
{
    if (!Archetype) return;
    ArchetypeData = Archetype;
    ArcRole = Archetype->Role;
    CurrentHealth = Archetype->MaxHealth;
    DetectionRange = Archetype->DetectionRange;
    AttackDamage = Archetype->AttackDamage;
    AttackRange = Archetype->AttackRange;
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
    APawn* Player = UGameplayStatics::GetPlayerPawn(this, 0);
    AIFRaidCharacter* RaidPlayer = Cast<AIFRaidCharacter>(Player);
    if (!RaidPlayer || RaidPlayer->GetRaidHealth() <= 0.0f || CurrentHealth <= 0.0f)
    {
        GetCharacterMovement()->StopMovementImmediately();
        CurrentTarget.Reset();
        return;
    }

    const FVector ToPlayer = Player->GetActorLocation() - GetActorLocation();
    const float Distance = ToPlayer.Size();
    if (Distance > DetectionRange)
    {
        CurrentTarget.Reset();
        GetCharacterMovement()->StopMovementImmediately();
        return;
    }

    CurrentTarget = Player;
    if (Distance > AttackRange * 0.8f)
    {
        AddMovementInput(ToPlayer.GetSafeNormal(), 1.0f);
    }
    else
    {
        GetCharacterMovement()->StopMovementImmediately();
        if (AttackCooldown <= 0.0f)
        {
            RaidPlayer->ReceiveRaidDamage(AttackDamage);
            AttackCooldown = 1.5f;
        }
    }
}
void AIFArcUnit::ReceiveRaidDamage(float Damage)
{
    if (Damage <= 0.0f || CurrentHealth <= 0.0f) return;
    CurrentHealth = FMath::Max(0.0f, CurrentHealth - Damage);
    if (CurrentHealth <= 0.0f) Destroy();
}
