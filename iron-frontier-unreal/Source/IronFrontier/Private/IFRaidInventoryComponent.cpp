#include "IFRaidInventoryComponent.h"
#include "Kismet/GameplayStatics.h"
#include "IFStashSaveGame.h"

namespace
{
    const TCHAR* IFStashSlot = TEXT("IF_PlayerStash");
    const int32 IFStashUser = 0;
}

UIFRaidInventoryComponent::UIFRaidInventoryComponent()
{
    PrimaryComponentTick.bCanEverTick = false;
    InventorySlots.SetNum(InventorySlotCapacity);
}
void UIFRaidInventoryComponent::BeginPlay()
{
    Super::BeginPlay();
    LoadStash();
    RebuildInventorySlots();
}
int32 UIFRaidInventoryComponent::GetCurrentCarryUnits() const
{
    return CarriedScrap + CarriedMedkits * 5 + CarriedParts * 3 + CarriedDataCores * 10;
}
void UIFRaidInventoryComponent::SetCarryCapacity(int32 NewCapacity)
{
    CarryCapacity = FMath::Max(1, NewCapacity);
}
int32 UIFRaidInventoryComponent::AddRaidScrap(int32 Amount)
{
    if (!bRaidActive || Amount <= 0) return 0;
    const int32 Added = FMath::Min(Amount, FMath::Max(0, CarryCapacity - GetCurrentCarryUnits()));
    CarriedScrap += Added;
    if (Added > 0) RebuildInventorySlots();
    return Added;
}
int32 UIFRaidInventoryComponent::AddRaidMedkits(int32 Amount)
{
    if (!bRaidActive || Amount <= 0) return 0;
    const int32 Free = FMath::Max(0, CarryCapacity - GetCurrentCarryUnits());
    const int32 Added = FMath::Min(Amount, Free / 5);
    CarriedMedkits += Added;
    if (Added > 0) RebuildInventorySlots();
    return Added;
}
int32 UIFRaidInventoryComponent::AddRaidParts(int32 Amount)
{
    if (!bRaidActive || Amount <= 0) return 0;
    const int32 Free = FMath::Max(0, CarryCapacity - GetCurrentCarryUnits());
    const int32 Added = FMath::Min(Amount, Free / 3);
    CarriedParts += Added;
    if (Added > 0) RebuildInventorySlots();
    return Added;
}
bool UIFRaidInventoryComponent::ConsumeRaidParts(int32 Amount)
{
    if (!bRaidActive || Amount <= 0 || CarriedParts < Amount) return false;
    CarriedParts -= Amount;
    RebuildInventorySlots();
    return true;
}
bool UIFRaidInventoryComponent::ConsumeCarriedMedkit()
{
    if (!bRaidActive || CarriedMedkits <= 0) return false;
    --CarriedMedkits;
    RebuildInventorySlots();
    return true;
}
int32 UIFRaidInventoryComponent::AddRaidDataCores(int32 Amount)
{
    if (!bRaidActive || Amount <= 0) return 0;
    const int32 Free = FMath::Max(0, CarryCapacity - GetCurrentCarryUnits());
    const int32 Added = FMath::Min(Amount, Free / 10);
    CarriedDataCores += Added;
    if (Added > 0) RebuildInventorySlots();
    return Added;
}
void UIFRaidInventoryComponent::LoseCarriedScrap()
{
    CarriedScrap = 0;
    CarriedMedkits = 0;
    CarriedParts = 0;
    CarriedDataCores = 0;
    bIsExtracting = false;
    ExtractionProgress = 0.0f;
    RebuildInventorySlots();
}
bool UIFRaidInventoryComponent::ExtractRaid()
{
    if (!bRaidActive) return false;
    StashScrap += CarriedScrap;
    StashMedkits += CarriedMedkits;
    StashParts += CarriedParts;
    StashDataCores += CarriedDataCores;
    CarriedScrap = CarriedMedkits = CarriedParts = CarriedDataCores = 0;
    bRaidActive = false;
    bIsExtracting = false;
    ExtractionProgress = 0.0f;
    RebuildInventorySlots();
    SaveStash();
    return true;
}
void UIFRaidInventoryComponent::RebuildInventorySlots()
{
    InventorySlots.SetNum(InventorySlotCapacity);
    for (FIFRaidInventorySlot& Slot : InventorySlots)
    {
        Slot.ItemType = EIFRaidItemType::Empty;
        Slot.Quantity = 0;
    }

    struct FStackView { EIFRaidItemType Type; int32 Quantity; };
    const FStackView Stacks[] = {
        { EIFRaidItemType::Scrap, CarriedScrap },
        { EIFRaidItemType::Medkit, CarriedMedkits },
        { EIFRaidItemType::MechanicalPart, CarriedParts },
        { EIFRaidItemType::DataCore, CarriedDataCores }
    };
    int32 SlotIndex = 0;
    for (const FStackView& Stack : Stacks)
    {
        if (Stack.Quantity <= 0 || SlotIndex >= InventorySlots.Num()) continue;
        InventorySlots[SlotIndex].ItemType = Stack.Type;
        InventorySlots[SlotIndex].Quantity = Stack.Quantity;
        ++SlotIndex;
    }
}
EIFRaidItemType UIFRaidInventoryComponent::GetSlotItemType(int32 Index) const
{
    return InventorySlots.IsValidIndex(Index) ? InventorySlots[Index].ItemType : EIFRaidItemType::Empty;
}
int32 UIFRaidInventoryComponent::GetSlotQuantity(int32 Index) const
{
    return InventorySlots.IsValidIndex(Index) ? InventorySlots[Index].Quantity : 0;
}
int32 UIFRaidInventoryComponent::GetFreeSlotCount() const
{
    int32 FreeSlots = 0;
    for (const FIFRaidInventorySlot& Slot : InventorySlots)
        if (Slot.ItemType == EIFRaidItemType::Empty) ++FreeSlots;
    return FreeSlots;
}
void UIFRaidInventoryComponent::LoadStash()
{
    if (!UGameplayStatics::DoesSaveGameExist(IFStashSlot, IFStashUser)) return;
    UIFStashSaveGame* Save = Cast<UIFStashSaveGame>(UGameplayStatics::LoadGameFromSlot(IFStashSlot, IFStashUser));
    if (!Save) return;
    StashScrap = FMath::Max(0, Save->Scrap);
    StashMedkits = FMath::Max(0, Save->Medkits);
    StashParts = FMath::Max(0, Save->Parts);
    StashDataCores = FMath::Max(0, Save->DataCores);
}
void UIFRaidInventoryComponent::SaveStash() const
{
    UIFStashSaveGame* Save = Cast<UIFStashSaveGame>(UGameplayStatics::CreateSaveGameObject(UIFStashSaveGame::StaticClass()));
    if (!Save) return;
    Save->Scrap = StashScrap;
    Save->Medkits = StashMedkits;
    Save->Parts = StashParts;
    Save->DataCores = StashDataCores;
    UGameplayStatics::SaveGameToSlot(Save, IFStashSlot, IFStashUser);
}
