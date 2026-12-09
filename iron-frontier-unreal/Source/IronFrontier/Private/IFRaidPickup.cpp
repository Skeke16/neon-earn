#include "IFRaidPickup.h"
#include "IFRaidCharacter.h"
#include "IFRaidInventoryComponent.h"
#include "Components/StaticMeshComponent.h"
#include "UObject/ConstructorHelpers.h"

AIFRaidPickup::AIFRaidPickup()
{
    PrimaryActorTick.bCanEverTick = false;
    Mesh = CreateDefaultSubobject<UStaticMeshComponent>(TEXT("LootMesh"));
    RootComponent = Mesh;
    static ConstructorHelpers::FObjectFinder<UStaticMesh> Cube(TEXT("/Engine/BasicShapes/Cube.Cube"));
    if (Cube.Succeeded()) Mesh->SetStaticMesh(Cube.Object);
    Mesh->SetCollisionProfileName(TEXT("BlockAll"));
    SetActorScale3D(FVector(0.35f));
}
void AIFRaidPickup::Interact_Implementation(AIFRaidCharacter* Character)
{
    if (!Character) return;
    UIFRaidInventoryComponent* Inventory = Character->FindComponentByClass<UIFRaidInventoryComponent>();
    if (!Inventory || !Inventory->IsRaidActive()) return;
    if (Inventory->AddRaidScrap(ScrapAmount) > 0) Destroy();
}