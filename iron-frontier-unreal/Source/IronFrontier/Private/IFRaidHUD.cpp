#include "IFRaidHUD.h"
#include "IFRaidCharacter.h"
#include "IFWeaponComponent.h"
#include "IFRaidInventoryComponent.h"
#include "Engine/Canvas.h"
#include "Engine/Engine.h"

void AIFRaidHUD::DrawHUD()
{
    Super::DrawHUD();
    const AIFRaidCharacter* Character = Cast<AIFRaidCharacter>(GetOwningPawn());
    if (!Character || !Canvas || !GEngine) return;

    const float X = 36.0f;
    float Y = Canvas->ClipY - 150.0f;
    const float LineHeight = 28.0f;
    const auto DrawLine = [this, X, &Y, LineHeight](const FString& Text)
    {
        Canvas->DrawText(GEngine->GetSmallFont(), Text, X, Y, 1.35f, 1.35f);
        Y += LineHeight;
    };

    DrawLine(FString::Printf(TEXT("HEALTH  %.0f / %.0f"), Character->GetRaidHealth(), Character->GetRaidMaxHealth()));
    if (const UIFWeaponComponent* Weapon = Character->GetRaidWeapon())
        DrawLine(FString::Printf(TEXT("AMMO  %d / %d"), Weapon->GetAmmoInMagazine(), Weapon->GetReserveAmmo()));
    if (const UIFRaidInventoryComponent* Inventory = Character->GetRaidInventory())
    {
        DrawLine(FString::Printf(TEXT("RAID SCRAP  %d"), Inventory->GetCarriedScrap()));
        DrawLine(FString::Printf(TEXT("STASH  %d"), Inventory->GetStashScrap()));
        DrawLine(TEXT("E  INTERACT / EXTRACT"));
    }
}