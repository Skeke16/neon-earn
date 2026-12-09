#include "IFLootContainer.h"
#include "IFRaidCharacter.h"
#include "IFRaidInventoryComponent.h"
#include "Components/StaticMeshComponent.h"
#include "UObject/ConstructorHelpers.h"

AIFLootContainer::AIFLootContainer()
{
    PrimaryActorTick.bCanEverTick = false;

    Mesh = CreateDefaultSubobject<UStaticMeshComponent>(TEXT("ContainerMesh"));
    RootComponent = Mesh;

    static ConstructorHelpers::FObjectFinder<UStaticMesh> Cube(TEXT("/Engine/BasicShapes/Cube.Cube"));
    if (Cube.Succeeded())
        Mesh->SetStaticMesh(Cube.Object);

    Mesh->SetCollisionProfileName(TEXT("BlockAll"));
    SetActorScale3D(FVector(0.9f, 0.7f, 0.55f));
}

void AIFLootContainer::Interact_Implementation(AIFRaidCharacter* Character)
{
    if (!Character || bIsOpened)
        return;

    UIFRaidInventoryComponent* Inventory = Character->GetRaidInventory();
    if (!Inventory || !Inventory->IsRaidActive())
        return;

    const int32 Low = FMath::Max(1, FMath::Min(MinimumScrap, MaximumScrap));
    const int32 High = FMath::Max(Low, FMath::Max(MinimumScrap, MaximumScrap));
    const int32 FoundScrap = FMath::RandRange(Low, High);

    Inventory->AddRaidScrap(FoundScrap);
    bIsOpened = true;

    // Simple blockout feedback: the opened crate becomes visibly flattened
    // and can no longer block the player's interaction trace.
    Mesh->SetCollisionEnabled(ECollisionEnabled::NoCollision);
    Mesh->SetRelativeScale3D(FVector(1.0f, 1.0f, 0.18f));
}
