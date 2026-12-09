#pragma once

#include "CoreMinimal.h"
#include "GameFramework/GameModeBase.h"
#include "IFGameMode.generated.h"

UCLASS()
class IRONFRONTIER_API AIFGameMode : public AGameModeBase
{
    GENERATED_BODY()

public:
    AIFGameMode();

protected:
    virtual void BeginPlay() override;

private:
    void SpawnBlockoutArena();
};
