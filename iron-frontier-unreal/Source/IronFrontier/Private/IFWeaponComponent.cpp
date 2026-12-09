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
    WeaponSlots.Reset();
    FIFWeaponSlotState Rifle;
    Rifle.Type = EIFWeaponType::AssaultRifle;
    Rifle.AmmoInMagazine = GetMagazineCapacity(Rifle.Type);
    Rifle.ReserveAmmo = 120;
    WeaponSlots.Add(Rifle);

    FIFWeaponSlotState Secondary;
    Secondary.Type = EIFWeaponType::SMG;
    Secondary.AmmoInMagazine = GetMagazineCapacity(Secondary.Type);
    Secondary.ReserveAmmo = 150;
    WeaponSlots.Add(Secondary);
    CurrentSlot = 0;
}
float UIFWeaponComponent::GetDamage(EIFWeaponType Type) const
{
    switch (Type)
    {
    case EIFWeaponType::SMG: return 19.0f;
    case EIFWeaponType::MarksmanRifle: return 58.0f;
    default: return 28.0f;
    }
}
float UIFWeaponComponent::GetRPM(EIFWeaponType Type) const
{
    switch (Type)
    {
    case EIFWeaponType::SMG: return 780.0f;
    case EIFWeaponType::MarksmanRifle: return 150.0f;
    default: return 540.0f;
    }
}
float UIFWeaponComponent::GetRange(EIFWeaponType Type) const
{
    switch (Type)
    {
    case EIFWeaponType::SMG: return 4200.0f;
    case EIFWeaponType::MarksmanRifle: return 10000.0f;
    default: return 6500.0f;
    }
}
int32 UIFWeaponComponent::GetMagazineCapacity(EIFWeaponType Type) const
{
    switch (Type)
    {
    case EIFWeaponType::SMG: return 36;
    case EIFWeaponType::MarksmanRifle: return 12;
    default: return 30;
    }
}
float UIFWeaponComponent::GetReloadDuration(EIFWeaponType Type) const
{
    switch (Type)
    {
    case EIFWeaponType::SMG: return 1.8f;
    case EIFWeaponType::MarksmanRifle: return 2.6f;
    default: return 2.1f;
    }
}
int32 UIFWeaponComponent::GetAmmoInMagazine() const
{
    return WeaponSlots.IsValidIndex(CurrentSlot) ? WeaponSlots[CurrentSlot].AmmoInMagazine : 0;
}
int32 UIFWeaponComponent::GetReserveAmmo() const
{
    return WeaponSlots.IsValidIndex(CurrentSlot) ? WeaponSlots[CurrentSlot].ReserveAmmo : 0;
}
FString UIFWeaponComponent::GetCurrentWeaponName() const
{
    if (!WeaponSlots.IsValidIndex(CurrentSlot)) return TEXT("NO WEAPON");
    switch (WeaponSlots[CurrentSlot].Type)
    {
    case EIFWeaponType::SMG: return TEXT("VECTOR-9 SMG");
    case EIFWeaponType::MarksmanRifle: return TEXT("M14 MARKSMAN");
    default: return TEXT("AR-4 ASSAULT RIFLE");
    }
}
float UIFWeaponComponent::GetCurrentWeaponDamage() const
{
    return WeaponSlots.IsValidIndex(CurrentSlot) ? GetDamage(WeaponSlots[CurrentSlot].Type) : 0.0f;
}
float UIFWeaponComponent::GetCurrentWeaponRPM() const
{
    return WeaponSlots.IsValidIndex(CurrentSlot) ? GetRPM(WeaponSlots[CurrentSlot].Type) : 0.0f;
}
bool UIFWeaponComponent::SwitchWeapon(int32 SlotIndex)
{
    if (bReloading || !WeaponSlots.IsValidIndex(SlotIndex) || SlotIndex == CurrentSlot) return false;
    CurrentSlot = SlotIndex;
    TimeUntilNextShot = 0.0f;
    return true;
}
void UIFWeaponComponent::Fire()
{
    if (bReloading || !WeaponSlots.IsValidIndex(CurrentSlot) || GetAmmoInMagazine() <= 0 || TimeUntilNextShot > 0.0f) return;
    AActor* Owner = GetOwner();
    APawn* PawnOwner = Cast<APawn>(Owner);
    AController* Controller = PawnOwner ? PawnOwner->GetController() : nullptr;
    if (!Owner || !Controller || !GetWorld()) return;
    const EIFWeaponType Type = WeaponSlots[CurrentSlot].Type;
    FVector ViewLocation;
    FRotator ViewRotation;
    Controller->GetPlayerViewPoint(ViewLocation, ViewRotation);
    const FVector TraceEnd = ViewLocation + ViewRotation.Vector() * GetRange(Type);
    FCollisionQueryParams Params(SCENE_QUERY_STAT(IFWeaponTrace), true, Owner);
    FHitResult Hit;
    GetWorld()->LineTraceSingleByChannel(Hit, ViewLocation, TraceEnd, ECC_Visibility, Params);
    --WeaponSlots[CurrentSlot].AmmoInMagazine;
    TimeUntilNextShot = 60.0f / FMath::Max(1.0f, GetRPM(Type));
    if (AIFArcUnit* Arc = Cast<AIFArcUnit>(Hit.GetActor())) Arc->ReceiveRaidDamage(GetDamage(Type));
}
void UIFWeaponComponent::Reload()
{
    if (bReloading || !WeaponSlots.IsValidIndex(CurrentSlot) || GetAmmoInMagazine() >= GetMagazineCapacity(WeaponSlots[CurrentSlot].Type) || GetReserveAmmo() <= 0 || !GetWorld()) return;
    bReloading = true;
    GetWorld()->GetTimerManager().SetTimer(ReloadTimer, this, &UIFWeaponComponent::FinishReload, GetReloadDuration(WeaponSlots[CurrentSlot].Type), false);
}
void UIFWeaponComponent::FinishReload()
{
    if (!WeaponSlots.IsValidIndex(CurrentSlot)) { bReloading = false; return; }
    FIFWeaponSlotState& Slot = WeaponSlots[CurrentSlot];
    const int32 Loaded = FMath::Min(GetMagazineCapacity(Slot.Type) - Slot.AmmoInMagazine, Slot.ReserveAmmo);
    Slot.AmmoInMagazine += Loaded;
    Slot.ReserveAmmo -= Loaded;
    bReloading = false;
}
void UIFWeaponComponent::TickComponent(float DeltaTime, ELevelTick TickType, FActorComponentTickFunction* ThisTickFunction)
{
    Super::TickComponent(DeltaTime, TickType, ThisTickFunction);
    TimeUntilNextShot = FMath::Max(0.0f, TimeUntilNextShot - DeltaTime);
}