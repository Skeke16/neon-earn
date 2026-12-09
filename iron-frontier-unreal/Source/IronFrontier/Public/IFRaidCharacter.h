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
    UFUNCTION(BlueprintCallable, Category="Health") bool UseMedkit();
    UFUNCTION(BlueprintCallable, Category="Equipment") bool EquipFieldArmor();
    UFUNCTION(BlueprintPure, Category="Equipment") float GetArmorDurability() const { return ArmorDurability; }
    UFUNCTION(BlueprintPure, Category="Equipment") float GetHelmetDurability() const { return HelmetDurability; }
    UFUNCTION(BlueprintPure, Category="Equipment") int32 GetBackpackCapacity() const { return BackpackCapacity; }
    UFUNCTION(BlueprintCallable, Category="Equipment") bool EquipFieldHelmet();
    UFUNCTION(BlueprintCallable, Category="Equipment") bool EquipFieldBackpack();
    UFUNCTION(BlueprintPure, Category="Health") float GetRaidHealth() const { return Health; }
    UFUNCTION(BlueprintPure, Category="Health") float GetRaidMaxHealth() const { return MaxHealth; }
    UFUNCTION(BlueprintPure, Category="Health") int32 GetMedkitsRemaining() const { return MedkitsRemaining; }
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
    UPROPERTY(VisibleAnywhere, Category="Equipment") float ArmorDurability = 0.0f;
    UPROPERTY(EditDefaultsOnly, Category="Equipment") float FieldArmorDurability = 60.0f;
    UPROPERTY(VisibleAnywhere, Category="Equipment") float HelmetDurability = 0.0f;
    UPROPERTY(EditDefaultsOnly, Category="Equipment") float FieldHelmetDurability = 35.0f;
    UPROPERTY(VisibleAnywhere, Category="Equipment") int32 BackpackCapacity = 80;
    UPROPERTY(EditDefaultsOnly, Category="Equipment") int32 UpgradedBackpackCapacity = 140;
    UPROPERTY(EditDefaultsOnly, Category="Health") int32 StartingMedkits = 2;
    UPROPERTY(VisibleAnywhere, Category="Health") int32 MedkitsRemaining = 2;
    UPROPERTY(EditDefaultsOnly, Category="Health") float MedkitHealAmount = 45.0f;
    bool bIsEliminated = false;
    FTimerHandle RespawnTimer;
    void RespawnAfterDelay();
    void UseMedkitInput();
    void EquipFieldArmorInput();
    void EquipFieldHelmetInput();
    void EquipFieldBackpackInput();
    void SelectPrimaryWeapon();
    void SelectSecondaryWeapon();
    void MoveForward(float Value);
    void MoveRight(float Value);
    void Turn(float Value);
    void LookUp(float Value);
    void Interact();
};
