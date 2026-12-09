#pragma once
#include "CoreMinimal.h"
#include "UObject/Interface.h"
#include "IFRaidInteractable.generated.h"

UINTERFACE(MinimalAPI)
class UIFRaidInteractable : public UInterface
{
    GENERATED_BODY()
};

class IRONFRONTIER_API IIFRaidInteractable
{
    GENERATED_BODY()
public:
    UFUNCTION(BlueprintNativeEvent, BlueprintCallable, Category="Raid")
    void Interact(class AIFRaidCharacter* Character);
};