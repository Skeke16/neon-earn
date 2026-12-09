#pragma once
#include "CoreMinimal.h"
#include "Components/ActorComponent.h"
#include "IFRaidInventoryComponent.generated.h"

UENUM(BlueprintType)
enum class EIFRaidItemType : uint8
{
    Empty,
    Scrap,
    Medkit,
    MechanicalPart,
    DataCore
};

USTRUCT(BlueprintType)
struct FIFRaidInventorySlot
{
    GENERATED_BODY()
    UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category="Inventory")
    EIFRaidItemType ItemType = EIFRaidItemType::Empty;
    UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category="Inventory")
    int32 Quantity = 0;
};

UCLASS(ClassGroup=(Raid), meta=(BlueprintSpawnableComponent))
class IRONFRONTIER_API UIFRaidInventoryComponent : public UActorComponent
{
    GENERATED_BODY()
public:
    UIFRaidInventoryComponent();
    UFUNCTION(BlueprintCallable, Category="Raid") int32 AddRaidScrap(int32 Amount);
    UFUNCTION(BlueprintCallable, Category="Raid") int32 AddRaidMedkits(int32 Amount);
    UFUNCTION(BlueprintCallable, Category="Raid") int32 AddRaidParts(int32 Amount);
    UFUNCTION(BlueprintCallable, Category="Inventory") bool ConsumeRaidParts(int32 Amount);
    UFUNCTION(BlueprintCallable, Category="Inventory") bool ConsumeCarriedMedkit();
    UFUNCTION(BlueprintCallable, Category="Raid") int32 AddRaidDataCores(int32 Amount);
    UFUNCTION(BlueprintCallable, Category="Inventory") void SetCarryCapacity(int32 NewCapacity);
    UFUNCTION(BlueprintPure, Category="Inventory") int32 GetCarryCapacity() const { return CarryCapacity; }
    UFUNCTION(BlueprintPure, Category="Inventory") int32 GetCurrentCarryUnits() const;
    UFUNCTION(BlueprintCallable, Category="Raid") bool ExtractRaid();
    UFUNCTION(BlueprintCallable, Category="Raid") void LoseCarriedScrap();
    UFUNCTION(BlueprintCallable, Category="Raid") void SetExtractionProgress(float Progress) { bIsExtracting = Progress > 0.0f; ExtractionProgress = FMath::Clamp(Progress, 0.0f, 1.0f); }
    UFUNCTION(BlueprintPure, Category="Raid") bool IsExtracting() const { return bIsExtracting; }
    UFUNCTION(BlueprintPure, Category="Raid") float GetExtractionProgress() const { return ExtractionProgress; }
    UFUNCTION(BlueprintPure, Category="Raid") int32 GetCarriedScrap() const { return CarriedScrap; }
    UFUNCTION(BlueprintPure, Category="Raid") int32 GetStashScrap() const { return StashScrap; }
    UFUNCTION(BlueprintPure, Category="Raid") int32 GetCarriedMedkits() const { return CarriedMedkits; }
    UFUNCTION(BlueprintPure, Category="Raid") int32 GetStashMedkits() const { return StashMedkits; }
    UFUNCTION(BlueprintPure, Category="Raid") int32 GetCarriedParts() const { return CarriedParts; }
    UFUNCTION(BlueprintPure, Category="Raid") int32 GetStashParts() const { return StashParts; }
    UFUNCTION(BlueprintPure, Category="Raid") int32 GetCarriedDataCores() const { return CarriedDataCores; }
    UFUNCTION(BlueprintPure, Category="Raid") int32 GetStashDataCores() const { return StashDataCores; }
    UFUNCTION(BlueprintPure, Category="Raid") bool IsRaidActive() const { return bRaidActive; }
    UFUNCTION(BlueprintPure, Category="Inventory") int32 GetSlotCount() const { return InventorySlots.Num(); }
    UFUNCTION(BlueprintPure, Category="Inventory") EIFRaidItemType GetSlotItemType(int32 Index) const;
    UFUNCTION(BlueprintPure, Category="Inventory") int32 GetSlotQuantity(int32 Index) const;
    UFUNCTION(BlueprintPure, Category="Inventory") int32 GetFreeSlotCount() const;
protected:
    virtual void BeginPlay() override;
private:
    static constexpr int32 InventorySlotCapacity = 12;
    UPROPERTY(VisibleAnywhere, Category="Inventory") TArray<FIFRaidInventorySlot> InventorySlots;
    UPROPERTY(VisibleAnywhere, Category="Inventory") int32 CarryCapacity = 80;
    UPROPERTY(VisibleAnywhere, Category="Raid") int32 CarriedScrap = 0;
    UPROPERTY(VisibleAnywhere, Category="Raid") int32 StashScrap = 0;
    UPROPERTY(VisibleAnywhere, Category="Raid") int32 CarriedMedkits = 0;
    UPROPERTY(VisibleAnywhere, Category="Raid") int32 StashMedkits = 0;
    UPROPERTY(VisibleAnywhere, Category="Raid") int32 CarriedParts = 0;
    UPROPERTY(VisibleAnywhere, Category="Raid") int32 StashParts = 0;
    UPROPERTY(VisibleAnywhere, Category="Raid") int32 CarriedDataCores = 0;
    UPROPERTY(VisibleAnywhere, Category="Raid") int32 StashDataCores = 0;
    UPROPERTY(VisibleAnywhere, Category="Raid") bool bRaidActive = true;
    UPROPERTY(VisibleAnywhere, Category="Raid") bool bIsExtracting = false;
    UPROPERTY(VisibleAnywhere, Category="Raid") float ExtractionProgress = 0.0f;
    void RebuildInventorySlots();
    void LoadStash();
    void SaveStash() const;
};
