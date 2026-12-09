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
}
void UIFRaidInventoryComponent::BeginPlay()
{
    Super::BeginPlay();
    LoadStash();
}
void UIFRaidInventoryComponent::AddRaidScrap(int32 Amount)
{
    if (bRaidActive && Amount > 0) CarriedScrap += Amount;
}
void UIFRaidInventoryComponent::AddRaidMedkits(int32 Amount)
{
    if (bRaidActive && Amount > 0) CarriedMedkits += Amount;
}
void UIFRaidInventoryComponent::AddRaidParts(int32 Amount)
{
    if (bRaidActive && Amount > 0) CarriedParts += Amount;
}
void UIFRaidInventoryComponent::AddRaidDataCores(int32 Amount)
{
    if (bRaidActive && Amount > 0) CarriedDataCores += Amount;
}
void UIFRaidInventoryComponent::LoseCarriedScrap()
{
    CarriedScrap = 0;
    CarriedMedkits = 0;
    CarriedParts = 0;
    CarriedDataCores = 0;
    bIsExtracting = false;
    ExtractionProgress = 0.0f;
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
    SaveStash();
    return true;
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
