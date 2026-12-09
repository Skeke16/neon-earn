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
    if (Cube.Succeeded()) Mesh->SetStaticMesh(Cube.Object);
    Mesh->SetCollisionProfileName(TEXT("BlockAll"));
    SetActorScale3D(FVector(0.9f, 0.7f, 0.55f));
}

void AIFLootContainer::SetContainerType(EIFLootContainerType NewType)
{
    ContainerType = NewType;
    switch (ContainerType)
    {
    case EIFLootContainerType::Medical: SetActorScale3D(FVector(0.65f, 0.65f, 0.8f)); break;
    case EIFLootContainerType::Technical: SetActorScale3D(FVector(1.0f, 0.8f, 0.65f)); break;
    case EIFLootContainerType::Secure: SetActorScale3D(FVector(0.75f, 0.75f, 0.75f)); break;
    case EIFLootContainerType::Supply:
    default: SetActorScale3D(FVector(0.9f, 0.7f, 0.55f)); break;
    }
}

void AIFLootContainer::Interact_Implementation(AIFRaidCharacter* Character)
{
    if (!Character || bIsOpened) return;
    UIFRaidInventoryComponent* Inventory = Character->GetRaidInventory();
    if (!Inventory || !Inventory->IsRaidActive()) return;

    // Roll contents once. Any loot that does not fit stays in this container.
    if (!bLootRolled)
    {
        switch (ContainerType)
        {
        case EIFLootContainerType::Medical:
            PendingMedkits = FMath::RandRange(1, 2);
            break;
        case EIFLootContainerType::Technical:
            PendingParts = FMath::RandRange(1, 3);
            PendingScrap = FMath::RandRange(8, 18);
            break;
        case EIFLootContainerType::Secure:
            PendingDataCores = 1;
            PendingScrap = FMath::RandRange(25, 55);
            break;
        case EIFLootContainerType::Supply:
        default:
            PendingScrap = FMath::RandRange(18, 42);
            break;
        }
        bLootRolled = true;
    }

    if (PendingDataCores > 0)
        PendingDataCores -= Inventory->AddRaidDataCores(PendingDataCores);
    if (PendingMedkits > 0)
        PendingMedkits -= Inventory->AddRaidMedkits(PendingMedkits);
    if (PendingParts > 0)
        PendingParts -= Inventory->AddRaidParts(PendingParts);
    if (PendingScrap > 0)
        PendingScrap -= Inventory->AddRaidScrap(PendingScrap);

    if (PendingScrap > 0 || PendingMedkits > 0 || PendingParts > 0 || PendingDataCores > 0)
        return;

    bIsOpened = true;
    Mesh->SetCollisionEnabled(ECollisionEnabled::NoCollision);
    Mesh->SetRelativeScale3D(FVector(1.0f, 1.0f, 0.18f));
}
