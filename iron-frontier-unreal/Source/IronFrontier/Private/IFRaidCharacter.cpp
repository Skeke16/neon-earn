#include "IFRaidCharacter.h"
#include "IFWeaponComponent.h"
#include "IFRaidInventoryComponent.h"
#include "IFRaidInteractable.h"
#include "Engine/World.h"
#include "GameFramework/GameModeBase.h"
#include "GameFramework/PlayerController.h"
#include "Camera/CameraComponent.h"
#include "GameFramework/SpringArmComponent.h"
#include "GameFramework/CharacterMovementComponent.h"
#include "Components/CapsuleComponent.h"
#include "Components/InputComponent.h"
#include "InputCoreTypes.h"

AIFRaidCharacter::AIFRaidCharacter()
{
    PrimaryActorTick.bCanEverTick = false;
    GetCapsuleComponent()->InitCapsuleSize(42.0f, 96.0f);
    bUseControllerRotationPitch = false;
    bUseControllerRotationYaw = false;
    bUseControllerRotationRoll = false;
    UCharacterMovementComponent* Movement = GetCharacterMovement();
    Movement->bOrientRotationToMovement = true;
    Movement->RotationRate = FRotator(0.0f, 540.0f, 0.0f);
    Movement->MaxWalkSpeed = 420.0f;
    Movement->BrakingDecelerationWalking = 1600.0f;
    Movement->JumpZVelocity = 420.0f;
    Movement->AirControl = 0.25f;
    CameraBoom = CreateDefaultSubobject<USpringArmComponent>(TEXT("CameraBoom"));
    CameraBoom->SetupAttachment(RootComponent);
    CameraBoom->TargetArmLength = 360.0f;
    CameraBoom->SetRelativeLocation(FVector(0.0f, 0.0f, 68.0f));
    CameraBoom->bUsePawnControlRotation = true;
    CameraBoom->bDoCollisionTest = true;
    FollowCamera = CreateDefaultSubobject<UCameraComponent>(TEXT("FollowCamera"));
    FollowCamera->SetupAttachment(CameraBoom, USpringArmComponent::SocketName);
    FollowCamera->bUsePawnControlRotation = false;
    WeaponComponent = CreateDefaultSubobject<UIFWeaponComponent>(TEXT("WeaponComponent"));
    RaidInventory = CreateDefaultSubobject<UIFRaidInventoryComponent>(TEXT("RaidInventory"));
}
void AIFRaidCharacter::BeginPlay()
{
    Super::BeginPlay();
    Health = MaxHealth;
    MedkitsRemaining = FMath::Max(0, StartingMedkits);
    if (RaidInventory) RaidInventory->SetCarryCapacity(BackpackCapacity);
}

void AIFRaidCharacter::ReceiveRaidDamage(float Amount)
{
    if (bIsEliminated || Amount <= 0.0f) return;
    float RemainingDamage = Amount;
    if (ArmorDurability > 0.0f)
    {
        const float Absorbed = FMath::Min(ArmorDurability, Amount * 0.5f);
        ArmorDurability = FMath::Max(0.0f, ArmorDurability - Absorbed);
        RemainingDamage -= Absorbed;
    }
    if (HelmetDurability > 0.0f)
    {
        const float HelmetAbsorbed = FMath::Min(HelmetDurability, RemainingDamage * 0.25f);
        HelmetDurability = FMath::Max(0.0f, HelmetDurability - HelmetAbsorbed);
        RemainingDamage -= HelmetAbsorbed;
    }
    Health = FMath::Max(0.0f, Health - RemainingDamage);
    if (Health > 0.0f) return;
    bIsEliminated = true;
    if (RaidInventory) RaidInventory->LoseCarriedScrap();
    ArmorDurability = 0.0f;
    HelmetDurability = 0.0f;
    GetCharacterMovement()->DisableMovement();
    if (Cast<APlayerController>(Controller))
        GetWorldTimerManager().SetTimer(RespawnTimer, this, &AIFRaidCharacter::RespawnAfterDelay, 4.0f, false);
}

bool AIFRaidCharacter::UseMedkit()
{
    if (bIsEliminated || Health >= MaxHealth) return false;
    if (RaidInventory && RaidInventory->ConsumeCarriedMedkit())
    {
        Health = FMath::Min(MaxHealth, Health + MedkitHealAmount);
        return true;
    }
    if (MedkitsRemaining <= 0) return false;
    --MedkitsRemaining;
    Health = FMath::Min(MaxHealth, Health + MedkitHealAmount);
    return true;
}

void AIFRaidCharacter::UseMedkitInput()
{
    UseMedkit();
}

bool AIFRaidCharacter::EquipFieldArmor()
{
    if (bIsEliminated || !RaidInventory || ArmorDurability > 0.0f) return false;
    if (!RaidInventory->ConsumeRaidParts(3)) return false;
    ArmorDurability = FieldArmorDurability;
    return true;
}

void AIFRaidCharacter::EquipFieldArmorInput()
{
    EquipFieldArmor();
}

bool AIFRaidCharacter::EquipFieldHelmet()
{
    if (bIsEliminated || !RaidInventory || HelmetDurability > 0.0f) return false;
    if (!RaidInventory->ConsumeRaidParts(2)) return false;
    HelmetDurability = FieldHelmetDurability;
    return true;
}

bool AIFRaidCharacter::EquipFieldBackpack()
{
    if (bIsEliminated || !RaidInventory || BackpackCapacity >= UpgradedBackpackCapacity) return false;
    if (!RaidInventory->ConsumeRaidParts(4)) return false;
    BackpackCapacity = UpgradedBackpackCapacity;
    RaidInventory->SetCarryCapacity(BackpackCapacity);
    return true;
}

void AIFRaidCharacter::EquipFieldHelmetInput()
{
    EquipFieldHelmet();
}

void AIFRaidCharacter::EquipFieldBackpackInput()
{
    EquipFieldBackpack();
}

void AIFRaidCharacter::SelectPrimaryWeapon()
{
    if (!bIsEliminated && WeaponComponent) WeaponComponent->SwitchWeapon(0);
}

void AIFRaidCharacter::SelectSecondaryWeapon()
{
    if (!bIsEliminated && WeaponComponent) WeaponComponent->SwitchWeapon(1);
}

void AIFRaidCharacter::RespawnAfterDelay()
{
    if (APlayerController* PC = Cast<APlayerController>(Controller))
        if (AGameModeBase* GM = GetWorld()->GetAuthGameMode()) GM->RestartPlayer(PC);
}
void AIFRaidCharacter::SetupPlayerInputComponent(UInputComponent* PlayerInputComponent)
{
    Super::SetupPlayerInputComponent(PlayerInputComponent);
    check(PlayerInputComponent);
    PlayerInputComponent->BindAxis("MoveForward", this, &AIFRaidCharacter::MoveForward);
    PlayerInputComponent->BindAxis("MoveRight", this, &AIFRaidCharacter::MoveRight);
    PlayerInputComponent->BindAxis("Turn", this, &AIFRaidCharacter::Turn);
    PlayerInputComponent->BindAxis("LookUp", this, &AIFRaidCharacter::LookUp);
    PlayerInputComponent->BindAction("Jump", IE_Pressed, this, &ACharacter::Jump);
    PlayerInputComponent->BindAction("Jump", IE_Released, this, &ACharacter::StopJumping);
    PlayerInputComponent->BindAction("Fire", IE_Pressed, WeaponComponent, &UIFWeaponComponent::Fire);
    PlayerInputComponent->BindAction("Reload", IE_Pressed, WeaponComponent, &UIFWeaponComponent::Reload);
    PlayerInputComponent->BindKey(EKeys::One, IE_Pressed, this, &AIFRaidCharacter::SelectPrimaryWeapon);
    PlayerInputComponent->BindKey(EKeys::Two, IE_Pressed, this, &AIFRaidCharacter::SelectSecondaryWeapon);
    PlayerInputComponent->BindAction("Interact", IE_Pressed, this, &AIFRaidCharacter::Interact);
    PlayerInputComponent->BindAction("UseMedkit", IE_Pressed, this, &AIFRaidCharacter::UseMedkitInput);
    PlayerInputComponent->BindKey(EKeys::Three, IE_Pressed, this, &AIFRaidCharacter::EquipFieldArmorInput);
    PlayerInputComponent->BindKey(EKeys::Five, IE_Pressed, this, &AIFRaidCharacter::EquipFieldHelmetInput);
    PlayerInputComponent->BindKey(EKeys::Four, IE_Pressed, this, &AIFRaidCharacter::EquipFieldBackpackInput);
}
void AIFRaidCharacter::MoveForward(float Value)
{
    if (Controller && !bIsEliminated && FMath::Abs(Value) > KINDA_SMALL_NUMBER)
        AddMovementInput(FRotationMatrix(Controller->GetControlRotation()).GetUnitAxis(EAxis::X), Value);
}
void AIFRaidCharacter::MoveRight(float Value)
{
    if (Controller && !bIsEliminated && FMath::Abs(Value) > KINDA_SMALL_NUMBER)
        AddMovementInput(FRotationMatrix(Controller->GetControlRotation()).GetUnitAxis(EAxis::Y), Value);
}
void AIFRaidCharacter::Turn(float Value) { if (!bIsEliminated) AddControllerYawInput(Value); }
void AIFRaidCharacter::LookUp(float Value) { if (!bIsEliminated) AddControllerPitchInput(Value); }

void AIFRaidCharacter::Interact()
{
    if (bIsEliminated || !Controller || !GetWorld()) return;
    if (RaidInventory && !RaidInventory->IsRaidActive()) return;
    FVector ViewLocation;
    FRotator ViewRotation;
    Controller->GetPlayerViewPoint(ViewLocation, ViewRotation);
    const FVector TraceEnd = ViewLocation + ViewRotation.Vector() * 350.0f;
    FCollisionQueryParams Params(SCENE_QUERY_STAT(IFInteractTrace), true, this);
    FHitResult Hit;
    if (!GetWorld()->LineTraceSingleByChannel(Hit, ViewLocation, TraceEnd, ECC_Visibility, Params)) return;
    AActor* Target = Hit.GetActor();
    if (Target && Target->GetClass()->ImplementsInterface(UIFRaidInteractable::StaticClass()))
        IIFRaidInteractable::Execute_Interact(Target, this);
}
