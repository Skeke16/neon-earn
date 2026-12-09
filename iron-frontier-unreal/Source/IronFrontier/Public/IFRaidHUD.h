#pragma once
#include "CoreMinimal.h"
#include "GameFramework/HUD.h"
#include "IFRaidHUD.generated.h"

UCLASS()
class IRONFRONTIER_API AIFRaidHUD : public AHUD
{
    GENERATED_BODY()
public:
    virtual void DrawHUD() override;
};