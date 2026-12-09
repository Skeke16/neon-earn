#pragma once
#include "CoreMinimal.h"
#include "GameFramework/Character.h"
#include "TimerManager.h"
#include "IFRaidCharacter.generated.h"

UCLASS()
class IRONFRONTIER_API AIFRaidCharacter : public ACharacter
{
    GENERATED_BODY()
public:
    AIFRaidCharacter();
    UFUNCTION(BlueprintCallable, Category="Health") void ReceiveRaidDamage(float Amount);
    UFUNCTION(BlueprintPure, Category="Health") float GetRaidHealth() const { return Health; }
    UFUNCTION(BlueprintPure, Category="Health") float GetRaidMaxHealth() const { return MaxHealth; }
    class UIFWeaponComponent* GetRaidWeapon() const { return WeaponComponent; }
    class UIFRaidInventoryComponent* GetRaidInventory() const { return RaidInventory; }
protected:
    virtual void BeginPlay() override;
    virtual void SetupPlayerInputComponent(UInputComponent* PlayerInputComponent) override;
private:
    UPROPERTY(VisibleAnywhere, Category="Camera") class USpringArmComponent* CameraBoom;
    UPROPERTY(VisibleAnywhere, Category="Camera") class UCameraComponent* FollowCamera;
    UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category="Combat", meta=(AllowPrivateAccess="true")) class UIFWeaponComponent* WeaponComponent;
    UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category="Raid", meta=(AllowPrivateAccess="true")) class UIFRaidInventoryComponent* RaidInventory;
    UPROPERTY(EditDefaultsOnly, Category="Health") float MaxHealth = 100.0f;
    UPROPERTY(VisibleAnywhere, Category="Health") float Health = 100.0f;
    bool bIsEliminated = false;
    FTimerHandle RespawnTimer;
    void RespawnAfterDelay();
    void MoveForward(float Value);
    void MoveRight(float Value);
    void Turn(float Value);
    void LookUp(float Value);
    void Interact();
};
