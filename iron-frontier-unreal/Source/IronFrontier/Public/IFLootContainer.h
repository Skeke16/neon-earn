#pragma once

#include "CoreMinimal.h"
#include "GameFramework/Actor.h"
#include "IFRaidInteractable.h"
#include "IFLootContainer.generated.h"

UCLASS()
class IRONFRONTIER_API AIFLootContainer : public AActor, public IIFRaidInteractable
{
    GENERATED_BODY()

public:
    AIFLootContainer();
    virtual void Interact_Implementation(class AIFRaidCharacter* Character) override;

    UFUNCTION(BlueprintPure, Category="Loot")
    bool IsOpened() const { return bIsOpened; }

protected:
    UPROPERTY(VisibleAnywhere, Category="Loot")
    TObjectPtr<class UStaticMeshComponent> Mesh;

    UPROPERTY(EditAnywhere, Category="Loot", meta=(ClampMin="1"))
    int32 MinimumScrap = 18;

    UPROPERTY(EditAnywhere, Category="Loot", meta=(ClampMin="1"))
    int32 MaximumScrap = 42;

    UPROPERTY(VisibleAnywhere, Category="Loot")
    bool bIsOpened = false;
};
