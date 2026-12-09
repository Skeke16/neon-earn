#pragma once

#include "CoreMinimal.h"
#include "GameFramework/PlayerController.h"
#include "IFPlayerController.generated.h"

UCLASS()
class IRONFRONTIER_API AIFPlayerController : public APlayerController
{
    GENERATED_BODY()

protected:
    virtual void BeginPlay() override;

private:
    void BuildMainMenu();

    UFUNCTION()
    void OnDeployClicked();

    UPROPERTY()
    TObjectPtr<class UUserWidget> MainMenuWidget;
};
