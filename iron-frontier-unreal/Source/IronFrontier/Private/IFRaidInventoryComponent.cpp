#include "IFRaidInventoryComponent.h"
#include "Kismet/GameplayStatics.h"
#include "GameFramework/SaveGame.h"

namespace
{
    const TCHAR* IFStashSlot = TEXT("IF_PlayerStash");
    const int32 IFStashUser = 0;
}

UCLASS()
class UIFStashSave : public USaveGame
{
    GENERATED_BODY()
public:
    UPROPERTY() int32 Scrap = 0;
};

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
    if (!bRaidActive || Amount <= 0) return;
    CarriedScrap += Amount;
}
bool UIFRaidInventoryComponent::ExtractRaid()
{
    if (!bRaidActive) return false;
    StashScrap += CarriedScrap;
    CarriedScrap = 0;
    bRaidActive = false;
    SaveStash();
    return true;
}
void UIFRaidInventoryComponent::LoadStash()
{
    if (!UGameplayStatics::DoesSaveGameExist(IFStashSlot, IFStashUser)) return;
    UIFStashSave* Save = Cast<UIFStashSave>(UGameplayStatics::LoadGameFromSlot(IFStashSlot, IFStashUser));
    if (Save) StashScrap = FMath::Max(0, Save->Scrap);
}
void UIFRaidInventoryComponent::SaveStash() const
{
    UIFStashSave* Save = Cast<UIFStashSave>(UGameplayStatics::CreateSaveGameObject(UIFStashSave::StaticClass()));
    if (!Save) return;
    Save->Scrap = StashScrap;
    UGameplayStatics::SaveGameToSlot(Save, IFStashSlot, IFStashUser);
}