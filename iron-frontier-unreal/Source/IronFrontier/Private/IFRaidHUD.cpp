#include "IFRaidHUD.h"
#include "IFRaidCharacter.h"
#include "IFWeaponComponent.h"
#include "IFRaidInventoryComponent.h"
#include "Engine/Canvas.h"
#include "Engine/Engine.h"
#include "GameFramework/PlayerController.h"

void AIFRaidHUD::DrawHUD()
{
    Super::DrawHUD();
    const APlayerController* PlayerController = GetOwningPlayerController();
    const AIFRaidCharacter* Character = PlayerController ? Cast<AIFRaidCharacter>(PlayerController->GetPawn()) : nullptr;
    if (!Character || !Canvas || !GEngine) return;

    const float X = 36.0f;
    float Y = Canvas->ClipY - 210.0f;
    const float LineHeight = 28.0f;
    const auto DrawLine = [this, X, &Y, LineHeight](const FString& Text)
    {
        Canvas->DrawText(GEngine->GetSmallFont(), Text, X, Y, 1.35f, 1.35f);
        Y += LineHeight;
    };

    const UIFRaidInventoryComponent* Inventory = Character->GetRaidInventory();
    if (Inventory && !Inventory->IsRaidActive())
    {
        DrawLine(TEXT("RAID COMPLETE  //  LOOT SECURED"));
        DrawLine(FString::Printf(TEXT("STASH  %d SCRAP"), Inventory->GetStashScrap()));
        return;
    }
    const float HealthRatio = Character->GetRaidMaxHealth() > 0.0f
        ? FMath::Clamp(Character->GetRaidHealth() / Character->GetRaidMaxHealth(), 0.0f, 1.0f) : 0.0f;
    const float BarWidth = 220.0f, BarHeight = 12.0f;
    DrawRect(FLinearColor(0.12f, 0.12f, 0.12f, 0.9f), X, Y, BarWidth, BarHeight);
    DrawRect(FLinearColor(0.15f, 0.85f, 0.35f, 1.0f), X, Y, BarWidth * HealthRatio, BarHeight);
    Y += 20.0f;
    DrawLine(FString::Printf(TEXT("HEALTH  %.0f / %.0f"), Character->GetRaidHealth(), Character->GetRaidMaxHealth()));
    DrawLine(FString::Printf(TEXT("MEDKITS  %d + %d LOOT  [H USE]"), Character->GetMedkitsRemaining(), Character->GetRaidInventory() ? Character->GetRaidInventory()->GetCarriedMedkits() : 0));
    DrawLine(FString::Printf(TEXT("VEST %.0f/60 [3: 3 PARTS]  HELMET %.0f/35 [5: 2 PARTS]"), Character->GetArmorDurability(), Character->GetHelmetDurability()));
    DrawLine(FString::Printf(TEXT("BACKPACK %d/140  [4: UPGRADE 4 PARTS]"), Character->GetBackpackCapacity()));
    if (const UIFWeaponComponent* Weapon = Character->GetRaidWeapon())
    {
        DrawLine(FString::Printf(TEXT("SLOT %d  %s"), Weapon->GetCurrentSlot() + 1, *Weapon->GetCurrentWeaponName()));
        DrawLine(FString::Printf(TEXT("AMMO  %d / %d  [1/2 SWITCH]"), Weapon->GetAmmoInMagazine(), Weapon->GetReserveAmmo()));
        DrawLine(FString::Printf(TEXT("DAMAGE %.0f  |  RPM %.0f"), Weapon->GetCurrentWeaponDamage(), Weapon->GetCurrentWeaponRPM()));
    }
    if (Inventory)
    {
        DrawLine(FString::Printf(TEXT("CARRY WEIGHT  %d / %d UNITS"), Inventory->GetCurrentCarryUnits(), Inventory->GetCarryCapacity()));
        DrawLine(FString::Printf(TEXT("RAID SCRAP  %d"), Inventory->GetCarriedScrap()));
        DrawLine(FString::Printf(TEXT("RAID MEDKITS  %d"), Inventory->GetCarriedMedkits()));
        DrawLine(FString::Printf(TEXT("RAID PARTS  %d"), Inventory->GetCarriedParts()));
        DrawLine(FString::Printf(TEXT("RAID DATA CORES  %d"), Inventory->GetCarriedDataCores()));
        DrawLine(FString::Printf(TEXT("STASH  %d SCRAP  |  %d MED  |  %d PARTS  |  %d CORES"),
            Inventory->GetStashScrap(), Inventory->GetStashMedkits(),
            Inventory->GetStashParts(), Inventory->GetStashDataCores()));
        if (Inventory->IsExtracting())
        {
            const int32 Percent = FMath::RoundToInt(Inventory->GetExtractionProgress() * 100.0f);
            DrawLine(FString::Printf(TEXT("EXTRACTING  %d%%  //  STAY IN ZONE"), Percent));
        }
        else DrawLine(TEXT("E  INTERACT / EXTRACT"));
    }

    if (Inventory)
    {
        const float PanelX = Canvas->ClipX - 330.0f;
        const float PanelY = 42.0f;
        const float Cell = 66.0f;
        const float Gap = 7.0f;
        Canvas->DrawText(GEngine->GetSmallFont(), TEXT("RAID INVENTORY  //  12 SLOTS"), PanelX, PanelY - 26.0f, 1.1f, 1.1f);
        for (int32 Slot = 0; Slot < Inventory->GetSlotCount(); ++Slot)
        {
            const int32 Column = Slot % 4;
            const int32 Row = Slot / 4;
            const float CellX = PanelX + Column * (Cell + Gap);
            const float CellY = PanelY + Row * (Cell + Gap);
            DrawRect(FLinearColor(0.035f, 0.055f, 0.075f, 0.88f), CellX, CellY, Cell, Cell);
            const EIFRaidItemType ItemType = Inventory->GetSlotItemType(Slot);
            FString Label = TEXT("--");
            switch (ItemType)
            {
            case EIFRaidItemType::Scrap: Label = TEXT("SCRAP"); break;
            case EIFRaidItemType::Medkit: Label = TEXT("MED"); break;
            case EIFRaidItemType::MechanicalPart: Label = TEXT("PART"); break;
            case EIFRaidItemType::DataCore: Label = TEXT("CORE"); break;
            default: break;
            }
            Canvas->DrawText(GEngine->GetSmallFont(), Label, CellX + 5.0f, CellY + 9.0f, 0.85f, 0.85f);
            if (ItemType != EIFRaidItemType::Empty)
                Canvas->DrawText(GEngine->GetSmallFont(), FString::Printf(TEXT("x%d"), Inventory->GetSlotQuantity(Slot)), CellX + 5.0f, CellY + 34.0f, 1.0f, 1.0f);
        }
    }
}