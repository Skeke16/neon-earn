#pragma once
#include "CoreMinimal.h"
#include "Components/ActorComponent.h"
#include "IFWeaponComponent.generated.h"

UCLASS(ClassGroup=(Combat), meta=(BlueprintSpawnableComponent))
class IRONFRONTIER_API UIFWeaponComponent : public UActorComponent
{
    GENERATED_BODY()
public:
    UIFWeaponComponent();
    UFUNCTION(BlueprintCallable, Category="Weapon") void Fire();
    UFUNCTION(BlueprintCallable, Category="Weapon") void Reload();
    UFUNCTION(BlueprintPure, Category="Weapon") int32 GetAmmoInMagazine() const { return AmmoInMagazine; }
    UFUNCTION(BlueprintPure, Category="Weapon") int32 GetReserveAmmo() const { return ReserveAmmo; }
protected:
    virtual void BeginPlay() override;
    virtual void TickComponent(float DeltaTime, ELevelTick TickType, FActorComponentTickFunction* ThisTickFunction) override;
private:
    UPROPERTY(EditDefaultsOnly, Category="Weapon|Stats") float Damage = 28.0f;
    UPROPERTY(EditDefaultsOnly, Category="Weapon|Stats") float RoundsPerMinute = 540.0f;
    UPROPERTY(EditDefaultsOnly, Category="Weapon|Stats") float EffectiveRange = 6500.0f;
    UPROPERTY(EditDefaultsOnly, Category="Weapon|Ammo") int32 MagazineCapacity = 30;
    UPROPERTY(EditDefaultsOnly, Category="Weapon|Ammo") float ReloadDuration = 2.1f;
    int32 AmmoInMagazine = 30;
    int32 ReserveAmmo = 120;
    bool bReloading = false;
    float TimeUntilNextShot = 0.0f;
    FTimerHandle ReloadTimer;
    void FinishReload();
};
