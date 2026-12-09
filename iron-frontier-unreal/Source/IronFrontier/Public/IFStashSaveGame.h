#pragma once
#include "CoreMinimal.h"
#include "GameFramework/SaveGame.h"
#include "IFStashSaveGame.generated.h"

UCLASS()
class IRONFRONTIER_API UIFStashSaveGame : public USaveGame
{
    GENERATED_BODY()
public:
    UPROPERTY() int32 Scrap = 0;
    UPROPERTY() int32 Medkits = 0;
    UPROPERTY() int32 Parts = 0;
    UPROPERTY() int32 DataCores = 0;
};
