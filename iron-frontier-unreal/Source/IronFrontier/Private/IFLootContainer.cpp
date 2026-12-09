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

    switch (ContainerType)
    {
    case EIFLootContainerType::Medical:
        Inventory->AddRaidMedkits(FMath::RandRange(1, 2));
        break;
    case EIFLootContainerType::Technical:
        Inventory->AddRaidParts(FMath::RandRange(1, 3));
        Inventory->AddRaidScrap(FMath::RandRange(8, 18));
        break;
    case EIFLootContainerType::Secure:
        Inventory->AddRaidDataCores(1);
        Inventory->AddRaidScrap(FMath::RandRange(25, 55));
        break;
    case EIFLootContainerType::Supply:
    default:
        Inventory->AddRaidScrap(FMath::RandRange(18, 42));
        break;
    }

    bIsOpened = true;
    Mesh->SetCollisionEnabled(ECollisionEnabled::NoCollision);
    Mesh->SetRelativeScale3D(FVector(1.0f, 1.0f, 0.18f));
}
