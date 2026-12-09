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
    DrawLine(FString::Printf(TEXT("MEDKITS  %d  [H USE]"), Character->GetMedkitsRemaining()));
    if (const UIFWeaponComponent* Weapon = Character->GetRaidWeapon())
        DrawLine(FString::Printf(TEXT("AMMO  %d / %d"), Weapon->GetAmmoInMagazine(), Weapon->GetReserveAmmo()));
    if (Inventory)
    {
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
}