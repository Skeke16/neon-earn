#pragma once
#include "CoreMinimal.h"
#include "Components/ActorComponent.h"
#include "IFWeaponComponent.generated.h"

UENUM(BlueprintType)
enum class EIFWeaponType : uint8
{
    AssaultRifle UMETA(DisplayName="Assault Rifle"),
    SMG UMETA(DisplayName="SMG"),
    MarksmanRifle UMETA(DisplayName="Marksman Rifle")
};

USTRUCT(BlueprintType)
struct FIFWeaponSlotState
{
    GENERATED_BODY()
    UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category="Weapon") EIFWeaponType Type = EIFWeaponType::AssaultRifle;
    UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category="Weapon") int32 AmmoInMagazine = 0;
    UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category="Weapon") int32 ReserveAmmo = 0;
};

UCLASS(ClassGroup=(Combat), meta=(BlueprintSpawnableComponent))
class IRONFRONTIER_API UIFWeaponComponent : public UActorComponent
{
    GENERATED_BODY()
public:
    UIFWeaponComponent();
    UFUNCTION(BlueprintCallable, Category="Weapon") void Fire();
    UFUNCTION(BlueprintCallable, Category="Weapon") void Reload();
    UFUNCTION(BlueprintCallable, Category="Weapon") bool SwitchWeapon(int32 SlotIndex);
    UFUNCTION(BlueprintPure, Category="Weapon") int32 GetAmmoInMagazine() const;
    UFUNCTION(BlueprintPure, Category="Weapon") int32 GetReserveAmmo() const;
    UFUNCTION(BlueprintPure, Category="Weapon") int32 GetCurrentSlot() const { return CurrentSlot; }
    UFUNCTION(BlueprintPure, Category="Weapon") int32 GetWeaponSlotCount() const { return WeaponSlots.Num(); }
    UFUNCTION(BlueprintPure, Category="Weapon") FString GetCurrentWeaponName() const;
    UFUNCTION(BlueprintPure, Category="Weapon") float GetCurrentWeaponDamage() const;
    UFUNCTION(BlueprintPure, Category="Weapon") float GetCurrentWeaponRPM() const;
protected:
    virtual void BeginPlay() override;
    virtual void TickComponent(float DeltaTime, ELevelTick TickType, FActorComponentTickFunction* ThisTickFunction) override;
private:
    UPROPERTY(VisibleAnywhere, Category="Weapon|Loadout") TArray<FIFWeaponSlotState> WeaponSlots;
    UPROPERTY(VisibleAnywhere, Category="Weapon|Loadout") int32 CurrentSlot = 0;
    bool bReloading = false;
    float TimeUntilNextShot = 0.0f;
    FTimerHandle ReloadTimer;
    float GetDamage(EIFWeaponType Type) const;
    float GetRPM(EIFWeaponType Type) const;
    float GetRange(EIFWeaponType Type) const;
    int32 GetMagazineCapacity(EIFWeaponType Type) const;
    float GetReloadDuration(EIFWeaponType Type) const;
    void FinishReload();
};