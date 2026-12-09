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
    UFUNCTION(BlueprintCallable, Category="Raid") void LoseCarriedScrap() { CarriedScrap = 0; bIsExtracting = false; ExtractionProgress = 0.0f; }
    UFUNCTION(BlueprintCallable, Category="Raid") void SetExtractionProgress(float Progress) { bIsExtracting = Progress > 0.0f; ExtractionProgress = FMath::Clamp(Progress, 0.0f, 1.0f); }
    UFUNCTION(BlueprintPure, Category="Raid") bool IsExtracting() const { return bIsExtracting; }
    UFUNCTION(BlueprintPure, Category="Raid") float GetExtractionProgress() const { return ExtractionProgress; }
    UFUNCTION(BlueprintPure, Category="Raid") int32 GetCarriedScrap() const { return CarriedScrap; }
    UFUNCTION(BlueprintPure, Category="Raid") int32 GetStashScrap() const { return StashScrap; }
    UFUNCTION(BlueprintPure, Category="Raid") bool IsRaidActive() const { return bRaidActive; }
protected:
    virtual void BeginPlay() override;
private:
    UPROPERTY(VisibleAnywhere, Category="Raid") int32 CarriedScrap = 0;
    UPROPERTY(VisibleAnywhere, Category="Raid") int32 StashScrap = 0;
    UPROPERTY(VisibleAnywhere, Category="Raid") bool bRaidActive = true;
    UPROPERTY(VisibleAnywhere, Category="Raid") bool bIsExtracting = false;
    UPROPERTY(VisibleAnywhere, Category="Raid") float ExtractionProgress = 0.0f;
    void LoadStash();
    void SaveStash() const;
};