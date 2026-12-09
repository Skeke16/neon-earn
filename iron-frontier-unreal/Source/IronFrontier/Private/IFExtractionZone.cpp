#include "IFExtractionZone.h"
#include "IFRaidCharacter.h"
#include "IFRaidInventoryComponent.h"
#include "Components/StaticMeshComponent.h"
#include "UObject/ConstructorHelpers.h"

AIFExtractionZone::AIFExtractionZone()
{
    PrimaryActorTick.bCanEverTick = false;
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
    if (!Character) return;
    UIFRaidInventoryComponent* Inventory = Character->FindComponentByClass<UIFRaidInventoryComponent>();
    if (Inventory) Inventory->ExtractRaid();
}