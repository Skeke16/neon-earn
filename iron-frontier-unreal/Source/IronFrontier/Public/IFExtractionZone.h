#pragma once
#include "CoreMinimal.h"
#include "GameFramework/Actor.h"
#include "IFRaidInteractable.h"
#include "IFExtractionZone.generated.h"

UCLASS()
class IRONFRONTIER_API AIFExtractionZone : public AActor, public IIFRaidInteractable
{
    GENERATED_BODY()
public:
    AIFExtractionZone();
    virtual void Interact_Implementation(class AIFRaidCharacter* Character) override;
protected:
    UPROPERTY(VisibleAnywhere) TObjectPtr<class UStaticMeshComponent> Mesh;
};