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
    virtual void Tick(float DeltaSeconds) override;
    virtual void Interact_Implementation(class AIFRaidCharacter* Character) override;
protected:
    UPROPERTY(VisibleAnywhere) TObjectPtr<class UStaticMeshComponent> Mesh;
private:
    TWeakObjectPtr<class AIFRaidCharacter> ExtractingCharacter;
    float ExtractionElapsed = 0.0f;
    UPROPERTY(EditDefaultsOnly, Category="Extraction") float ExtractionDuration = 6.0f;
    UPROPERTY(EditDefaultsOnly, Category="Extraction") float ExtractionRadius = 350.0f;
    void CancelExtraction();
};