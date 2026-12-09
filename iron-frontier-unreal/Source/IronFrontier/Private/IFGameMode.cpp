#include "IFGameMode.h"
#include "IFPlayerController.h"
#include "IFRaidCharacter.h"
#include "IFRaidPickup.h"
#include "IFLootContainer.h"
#include "IFExtractionZone.h"
#include "IFRaidHUD.h"
#include "IFArcUnit.h"
#include "Engine/StaticMeshActor.h"
#include "Engine/StaticMesh.h"
#include "Engine/PlayerStart.h"

AIFGameMode::AIFGameMode()
{
    PlayerControllerClass = AIFPlayerController::StaticClass();
    HUDClass = AIFRaidHUD::StaticClass();
    DefaultPawnClass = AIFRaidCharacter::StaticClass();
    bStartPlayersAsSpectators = false;
}

void AIFGameMode::BeginPlay()
{
    Super::BeginPlay();
    SpawnBlockoutArena();
}

void AIFGameMode::SpawnBlockoutArena()
{
    UWorld* World = GetWorld();
    if (!World) return;

    // The project has no authored level yet. Create a valid player start in the runtime test yard.
    World->SpawnActor<APlayerStart>(APlayerStart::StaticClass(), FVector(0.0f, 0.0f, 0.0f), FRotator::ZeroRotator);

    UStaticMesh* Cube = LoadObject<UStaticMesh>(nullptr, TEXT("/Engine/BasicShapes/Cube.Cube"));
    if (!Cube) return;

    auto AddBlock = [World, Cube](const FVector& Location, const FVector& Scale)
    {
        AStaticMeshActor* Block = World->SpawnActor<AStaticMeshActor>(Location, FRotator::ZeroRotator);
        if (!Block) return;
        UStaticMeshComponent* Mesh = Block->GetStaticMeshComponent();
        Mesh->SetStaticMesh(Cube);
        Block->SetActorScale3D(Scale);
        Block->SetMobility(EComponentMobility::Static);
    };

    // Greybox industrial test yard. Replace with authored modular environment assets later.
    AddBlock(FVector(0, 0, -150), FVector(32, 32, 1));
    AddBlock(FVector(0, 1650, 250), FVector(32, 1, 6));
    AddBlock(FVector(0, -1650, 250), FVector(32, 1, 6));
    AddBlock(FVector(1650, 0, 250), FVector(1, 32, 6));
    AddBlock(FVector(-1650, 0, 250), FVector(1, 32, 6));

    AddBlock(FVector(450, 250, 70), FVector(3, 0.8f, 1.4f));
    AddBlock(FVector(-500, -180, 70), FVector(2.4f, 0.8f, 1.4f));
    AddBlock(FVector(150, -700, 70), FVector(0.8f, 3, 1.4f));
    AddBlock(FVector(-800, 650, 70), FVector(3, 0.8f, 1.4f));
    AddBlock(FVector(850, 850, 110), FVector(1.5f, 1.5f, 2.2f));

    const FVector LootLocations[] = {
        FVector(350, 420, -82.5f), FVector(-420, 260, -82.5f),
        FVector(720, -520, -82.5f), FVector(-900, -620, -82.5f),
        FVector(1050, 300, -82.5f), FVector(-250, 1050, -82.5f)
    };
    for (const FVector& LootLocation : LootLocations)
        World->SpawnActor<AIFRaidPickup>(AIFRaidPickup::StaticClass(), LootLocation, FRotator::ZeroRotator);

    // Four searchable container classes: supplies, medical, technical and secure.
    struct FContainerSpawn
    {
        FVector Location;
        EIFLootContainerType Type;
    };
    const FContainerSpawn Containers[] = {
        { FVector(980, -260, -95), EIFLootContainerType::Supply },
        { FVector(-1080, 180, -95), EIFLootContainerType::Medical },
        { FVector(280, 1120, -95), EIFLootContainerType::Technical },
        { FVector(-720, -1080, -95), EIFLootContainerType::Secure }
    };
    for (const FContainerSpawn& Entry : Containers)
    {
        AIFLootContainer* Container = World->SpawnActor<AIFLootContainer>(
            AIFLootContainer::StaticClass(), Entry.Location, FRotator::ZeroRotator);
        if (Container) Container->SetContainerType(Entry.Type);
    }

    World->SpawnActor<AIFExtractionZone>(
        AIFExtractionZone::StaticClass(), FVector(1180, 1180, -96), FRotator::ZeroRotator);
    World->SpawnActor<AIFArcUnit>(AIFArcUnit::StaticClass(), FVector(650, -850, 0), FRotator::ZeroRotator);
}
