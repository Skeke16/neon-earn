#pragma once
#include "CoreMinimal.h"
#include "GameFramework/Character.h"
#include "IFRaidCharacter.generated.h"

UCLASS()
class IRONFRONTIER_API AIFRaidCharacter : public ACharacter
{
    GENERATED_BODY()
public:
    AIFRaidCharacter();
protected:
    virtual void BeginPlay() override;
    virtual void SetupPlayerInputComponent(UInputComponent* PlayerInputComponent) override;
private:
    UPROPERTY(VisibleAnywhere, Category="Camera") class USpringArmComponent* CameraBoom;
    UPROPERTY(VisibleAnywhere, Category="Camera") class UCameraComponent* FollowCamera;
    UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category="Combat", meta=(AllowPrivateAccess="true")) class UIFWeaponComponent* WeaponComponent;
    UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category="Raid", meta=(AllowPrivateAccess="true")) class UIFRaidInventoryComponent* RaidInventory;
    void MoveForward(float Value);
    void MoveRight(float Value);
    void Turn(float Value);
    void LookUp(float Value);
    void Interact();
};
