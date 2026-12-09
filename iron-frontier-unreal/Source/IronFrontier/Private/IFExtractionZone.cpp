#include "IFExtractionZone.h"
#include "IFRaidCharacter.h"
#include "IFRaidInventoryComponent.h"
#include "Components/StaticMeshComponent.h"
#include "UObject/ConstructorHelpers.h"

AIFExtractionZone::AIFExtractionZone()
{
    PrimaryActorTick.bCanEverTick = true;
    PrimaryActorTick.TickInterval = 0.1f;
    Mesh = CreateDefaultSubobject<UStaticMeshComponent>(TEXT("ExtractionMarker"));
    RootComponent = Mesh;
    static ConstructorHelpers::FObjectFinder<UStaticMesh> Cube(TEXT("/Engine/BasicShapes/Cube.Cube"));
    if (Cube.Succeeded()) Mesh->SetStaticMesh(Cube.Object);
    Mesh->SetCollisionEnabled(ECollisionEnabled::QueryOnly);
    Mesh->SetCollisionResponseToAllChannels(ECR_Ignore);
    Mesh->SetCollisionResponseToChannel(ECC_Visibility, ECR_Block);
    SetActorScale3D(FVector(2.0f, 2.0f, 0.08f));
}
void AIFExtractionZone::Interact_Implementation(AIFRaidCharacter* Character)
{
    if (!Character || ExtractingCharacter.IsValid()) return;
    UIFRaidInventoryComponent* Inventory = Character->GetRaidInventory();
    if (!Inventory || !Inventory->IsRaidActive()) return;
    ExtractingCharacter = Character;
    ExtractionElapsed = 0.0f;
    Inventory->SetExtractionProgress(0.001f);
}
void AIFExtractionZone::Tick(float DeltaSeconds)
{
    Super::Tick(DeltaSeconds);
    AIFRaidCharacter* Character = ExtractingCharacter.Get();
    if (!Character) return;
    UIFRaidInventoryComponent* Inventory = Character->GetRaidInventory();
    if (!Inventory || !Inventory->IsRaidActive() || Character->GetRaidHealth() <= 0.0f ||
        FVector::DistSquared(Character->GetActorLocation(), GetActorLocation()) > FMath::Square(ExtractionRadius))
    {
        CancelExtraction();
        return;
    }
    ExtractionElapsed = FMath::Min(ExtractionDuration, ExtractionElapsed + DeltaSeconds);
    Inventory->SetExtractionProgress(ExtractionElapsed / ExtractionDuration);
    if (ExtractionElapsed >= ExtractionDuration)
    {
        Inventory->ExtractRaid();
        ExtractingCharacter.Reset();
        ExtractionElapsed = 0.0f;
    }
}
void AIFExtractionZone::CancelExtraction()
{
    if (AIFRaidCharacter* Character = ExtractingCharacter.Get())
        if (UIFRaidInventoryComponent* Inventory = Character->GetRaidInventory())
            Inventory->SetExtractionProgress(0.0f);
    ExtractingCharacter.Reset();
    ExtractionElapsed = 0.0f;
}