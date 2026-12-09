#include "IFWeaponComponent.h"
#include "IFArcUnit.h"
#include "GameFramework/Actor.h"
#include "GameFramework/Controller.h"
#include "GameFramework/Pawn.h"
#include "Engine/World.h"
#include "TimerManager.h"

UIFWeaponComponent::UIFWeaponComponent()
{
    PrimaryComponentTick.bCanEverTick = true;
}
void UIFWeaponComponent::BeginPlay()
{
    Super::BeginPlay();
    AmmoInMagazine = MagazineCapacity;
}
void UIFWeaponComponent::Fire()
{
    if (bReloading || AmmoInMagazine <= 0 || TimeUntilNextShot > 0.0f) return;
    AActor* Owner = GetOwner();
    APawn* PawnOwner = Cast<APawn>(Owner);
    AController* Controller = PawnOwner ? PawnOwner->GetController() : nullptr;
    if (!Owner || !Controller || !GetWorld()) return;
    FVector ViewLocation;
    FRotator ViewRotation;
    Controller->GetPlayerViewPoint(ViewLocation, ViewRotation);
    const FVector TraceEnd = ViewLocation + ViewRotation.Vector() * EffectiveRange;
    FCollisionQueryParams Params(SCENE_QUERY_STAT(IFWeaponTrace), true, Owner);
    FHitResult Hit;
    GetWorld()->LineTraceSingleByChannel(Hit, ViewLocation, TraceEnd, ECC_Visibility, Params);
    --AmmoInMagazine;
    TimeUntilNextShot = 60.0f / FMath::Max(1.0f, RoundsPerMinute);
    if (AIFArcUnit* Arc = Cast<AIFArcUnit>(Hit.GetActor())) Arc->ReceiveRaidDamage(Damage);
}
void UIFWeaponComponent::Reload()
{
    if (bReloading || AmmoInMagazine >= MagazineCapacity || ReserveAmmo <= 0 || !GetWorld()) return;
    bReloading = true;
    GetWorld()->GetTimerManager().SetTimer(ReloadTimer, this, &UIFWeaponComponent::FinishReload, ReloadDuration, false);
}
void UIFWeaponComponent::FinishReload()
{
    const int32 Loaded = FMath::Min(MagazineCapacity - AmmoInMagazine, ReserveAmmo);
    AmmoInMagazine += Loaded;
    ReserveAmmo -= Loaded;
    bReloading = false;
}
void UIFWeaponComponent::TickComponent(float DeltaTime, ELevelTick TickType, FActorComponentTickFunction* ThisTickFunction)
{
    Super::TickComponent(DeltaTime, TickType, ThisTickFunction);
    TimeUntilNextShot = FMath::Max(0.0f, TimeUntilNextShot - DeltaTime);
}
