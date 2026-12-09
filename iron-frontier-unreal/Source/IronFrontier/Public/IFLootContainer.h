#pragma once

#include "CoreMinimal.h"
#include "GameFramework/Actor.h"
#include "IFRaidInteractable.h"
#include "IFLootContainer.generated.h"

UENUM(BlueprintType)
enum class EIFLootContainerType : uint8
{
    Supply,
    Medical,
    Technical,
    Secure
};

UCLASS()
class IRONFRONTIER_API AIFLootContainer : public AActor, public IIFRaidInteractable
{
    GENERATED_BODY()
public:
    AIFLootContainer();
    virtual void Interact_Implementation(class AIFRaidCharacter* Character) override;
    UFUNCTION(BlueprintPure, Category="Loot") bool IsOpened() const { return bIsOpened; }
    void SetContainerType(EIFLootContainerType NewType);

protected:
    UPROPERTY(VisibleAnywhere, Category="Loot")
    TObjectPtr<class UStaticMeshComponent> Mesh;
    UPROPERTY(EditAnywhere, Category="Loot")
    EIFLootContainerType ContainerType = EIFLootContainerType::Supply;
    UPROPERTY(VisibleAnywhere, Category="Loot")
    bool bIsOpened = false;
    UPROPERTY(VisibleAnywhere, Category="Loot")
    bool bLootRolled = false;
    UPROPERTY(VisibleAnywhere, Category="Loot")
    int32 PendingScrap = 0;
    UPROPERTY(VisibleAnywhere, Category="Loot")
    int32 PendingMedkits = 0;
    UPROPERTY(VisibleAnywhere, Category="Loot")
    int32 PendingParts = 0;
    UPROPERTY(VisibleAnywhere, Category="Loot")
    int32 PendingDataCores = 0;
};
