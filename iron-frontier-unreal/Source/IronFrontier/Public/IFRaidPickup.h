#pragma once
#include "CoreMinimal.h"
#include "GameFramework/Actor.h"
#include "IFRaidInteractable.h"
#include "IFRaidPickup.generated.h"

UCLASS()
class IRONFRONTIER_API AIFRaidPickup : public AActor, public IIFRaidInteractable
{
    GENERATED_BODY()
public:
    AIFRaidPickup();
    virtual void Interact_Implementation(class AIFRaidCharacter* Character) override;
protected:
    UPROPERTY(VisibleAnywhere) TObjectPtr<class UStaticMeshComponent> Mesh;
    UPROPERTY(EditAnywhere, Category="Loot", meta=(ClampMin="1")) int32 ScrapAmount = 10;
};