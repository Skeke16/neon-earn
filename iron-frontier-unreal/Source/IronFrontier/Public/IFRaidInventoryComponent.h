#pragma once
#include "CoreMinimal.h"
#include "Components/ActorComponent.h"
#include "IFRaidInventoryComponent.generated.h"

UCLASS(ClassGroup=(Raid), meta=(BlueprintSpawnableComponent))
class IRONFRONTIER_API UIFRaidInventoryComponent : public UActorComponent
{
    GENERATED_BODY()
public:
    UIFRaidInventoryComponent();
    UFUNCTION(BlueprintCallable, Category="Raid") void AddRaidScrap(int32 Amount);
    UFUNCTION(BlueprintCallable, Category="Raid") bool ExtractRaid();
    UFUNCTION(BlueprintCallable, Category="Raid") void LoseCarriedScrap() { CarriedScrap = 0; }
    UFUNCTION(BlueprintPure, Category="Raid") int32 GetCarriedScrap() const { return CarriedScrap; }
    UFUNCTION(BlueprintPure, Category="Raid") int32 GetStashScrap() const { return StashScrap; }
    UFUNCTION(BlueprintPure, Category="Raid") bool IsRaidActive() const { return bRaidActive; }
protected:
    virtual void BeginPlay() override;
private:
    UPROPERTY(VisibleAnywhere, Category="Raid") int32 CarriedScrap = 0;
    UPROPERTY(VisibleAnywhere, Category="Raid") int32 StashScrap = 0;
    UPROPERTY(VisibleAnywhere, Category="Raid") bool bRaidActive = true;
    void LoadStash();
    void SaveStash() const;
};