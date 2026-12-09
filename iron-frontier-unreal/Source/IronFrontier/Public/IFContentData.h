#pragma once

#include "CoreMinimal.h"
#include "Engine/PrimaryDataAsset.h"
#include "IFContentData.generated.h"

UENUM(BlueprintType)
enum class EIFRarity : uint8
{
    Common, Uncommon, Rare, Epic, Legendary, Mythic
};

UENUM(BlueprintType)
enum class EIFWeaponClass : uint8
{
    AssaultRifle, SMG, Shotgun, MarksmanRifle, SniperRifle, LMG, Pistol
};

UENUM(BlueprintType)
enum class EIFArcRole : uint8
{
    Scout, Assault, Sniper, Suppression, Heavy, Aerial, Boss
};

UCLASS(BlueprintType)
class IRONFRONTIER_API UIFOperatorSkin : public UPrimaryDataAsset
{
    GENERATED_BODY()
public:
    UPROPERTY(EditDefaultsOnly, BlueprintReadOnly, Category="Identity")
    FName SkinId;
    UPROPERTY(EditDefaultsOnly, BlueprintReadOnly, Category="Identity")
    FText DisplayName;
    UPROPERTY(EditDefaultsOnly, BlueprintReadOnly, Category="Identity")
    EIFRarity Rarity = EIFRarity::Common;
    UPROPERTY(EditDefaultsOnly, BlueprintReadOnly, Category="Appearance")
    TSoftObjectPtr<USkeletalMesh> BodyMesh;
    UPROPERTY(EditDefaultsOnly, BlueprintReadOnly, Category="Appearance")
    TArray<TSoftObjectPtr<UMaterialInterface>> BodyMaterials;
    UPROPERTY(EditDefaultsOnly, BlueprintReadOnly, Category="Appearance")
    TSoftObjectPtr<UTexture2D> PreviewImage;
};

UCLASS(BlueprintType)
class IRONFRONTIER_API UIFWeaponDefinition : public UPrimaryDataAsset
{
    GENERATED_BODY()
public:
    UPROPERTY(EditDefaultsOnly, BlueprintReadOnly, Category="Weapon")
    FName WeaponId;
    UPROPERTY(EditDefaultsOnly, BlueprintReadOnly, Category="Weapon")
    FText DisplayName;
    UPROPERTY(EditDefaultsOnly, BlueprintReadOnly, Category="Weapon")
    EIFWeaponClass WeaponClass = EIFWeaponClass::AssaultRifle;
    UPROPERTY(EditDefaultsOnly, BlueprintReadOnly, Category="Weapon")
    float BaseDamage = 25.0f;
    UPROPERTY(EditDefaultsOnly, BlueprintReadOnly, Category="Weapon")
    float RoundsPerMinute = 600.0f;
    UPROPERTY(EditDefaultsOnly, BlueprintReadOnly, Category="Weapon")
    int32 MagazineSize = 30;
    UPROPERTY(EditDefaultsOnly, BlueprintReadOnly, Category="Weapon")
    float EffectiveRange = 3000.0f;
    UPROPERTY(EditDefaultsOnly, BlueprintReadOnly, Category="Appearance")
    TSoftObjectPtr<USkeletalMesh> WeaponMesh;
    UPROPERTY(EditDefaultsOnly, BlueprintReadOnly, Category="Appearance")
    TSoftObjectPtr<UTexture2D> PreviewImage;
};

UCLASS(BlueprintType)
class IRONFRONTIER_API UIFWeaponSkin : public UPrimaryDataAsset
{
    GENERATED_BODY()
public:
    UPROPERTY(EditDefaultsOnly, BlueprintReadOnly, Category="Identity")
    FName SkinId;
    UPROPERTY(EditDefaultsOnly, BlueprintReadOnly, Category="Identity")
    FText DisplayName;
    UPROPERTY(EditDefaultsOnly, BlueprintReadOnly, Category="Identity")
    EIFRarity Rarity = EIFRarity::Common;
    UPROPERTY(EditDefaultsOnly, BlueprintReadOnly, Category="Compatibility")
    TSoftObjectPtr<UIFWeaponDefinition> CompatibleWeapon;
    UPROPERTY(EditDefaultsOnly, BlueprintReadOnly, Category="Appearance")
    TArray<TSoftObjectPtr<UMaterialInterface>> WeaponMaterials;
    UPROPERTY(EditDefaultsOnly, BlueprintReadOnly, Category="Appearance")
    TSoftObjectPtr<UTexture2D> PreviewImage;
};

UCLASS(BlueprintType)
class IRONFRONTIER_API UIFArcArchetype : public UPrimaryDataAsset
{
    GENERATED_BODY()
public:
    UPROPERTY(EditDefaultsOnly, BlueprintReadOnly, Category="Identity")
    FName ArcId;
    UPROPERTY(EditDefaultsOnly, BlueprintReadOnly, Category="Identity")
    FText DisplayName;
    UPROPERTY(EditDefaultsOnly, BlueprintReadOnly, Category="Identity")
    EIFRarity Rarity = EIFRarity::Common;
    UPROPERTY(EditDefaultsOnly, BlueprintReadOnly, Category="Combat")
    EIFArcRole Role = EIFArcRole::Scout;
    UPROPERTY(EditDefaultsOnly, BlueprintReadOnly, Category="Combat")
    float MaxHealth = 100.0f;
    UPROPERTY(EditDefaultsOnly, BlueprintReadOnly, Category="Combat")
    float MoveSpeed = 300.0f;
    UPROPERTY(EditDefaultsOnly, BlueprintReadOnly, Category="Combat")
    float DetectionRange = 1800.0f;
    UPROPERTY(EditDefaultsOnly, BlueprintReadOnly, Category="Combat")
    float AttackDamage = 10.0f;
    UPROPERTY(EditDefaultsOnly, BlueprintReadOnly, Category="Combat")
    float AttackRange = 1200.0f;
    UPROPERTY(EditDefaultsOnly, BlueprintReadOnly, Category="Combat", meta=(ClampMin="0.2"))
    float AttackInterval = 1.5f;
    UPROPERTY(EditDefaultsOnly, BlueprintReadOnly, Category="Appearance")
    TSoftObjectPtr<USkeletalMesh> MachineMesh;
    UPROPERTY(EditDefaultsOnly, BlueprintReadOnly, Category="Appearance")
    TArray<TSoftObjectPtr<UMaterialInterface>> MachineMaterials;
    UPROPERTY(EditDefaultsOnly, BlueprintReadOnly, Category="Appearance")
    TSoftObjectPtr<UTexture2D> PreviewImage;
};
