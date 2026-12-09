#include "IFArcUnit.h"
#include "GameFramework/CharacterMovementComponent.h"
#include "Kismet/GameplayStatics.h"
#include "GameFramework/Pawn.h"

AIFArcUnit::AIFArcUnit()
{
    PrimaryActorTick.bCanEverTick = true;
    GetCharacterMovement()->MaxWalkSpeed = 300.0f;
    AutoPossessAI = EAutoPossessAI::PlacedInWorldOrSpawned;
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
    GetCharacterMovement()->MaxWalkSpeed = Archetype->MoveSpeed;
    if (Archetype->MachineMesh.IsValid())
        GetMesh()->SetSkeletalMesh(Archetype->MachineMesh.Get());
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
    if (!Player || CurrentHealth <= 0.0f) return;
    const float Distance = FVector::Dist(GetActorLocation(), Player->GetActorLocation());
    if (Distance > DetectionRange)
    {
        CurrentTarget.Reset();
        return;
    }
    CurrentTarget = Player;
    if (Distance <= AttackRange && AttackCooldown <= 0.0f)
    {
        // Prototype placeholder: replace with role-specific projectiles/melee and perception/LOS.
        AttackCooldown = 1.5f;
    }
}

void AIFArcUnit::ReceiveRaidDamage(float Damage)
{
    if (Damage <= 0.0f || CurrentHealth <= 0.0f) return;
    CurrentHealth = FMath::Max(0.0f, CurrentHealth - Damage);
    if (CurrentHealth <= 0.0f) Destroy();
}
