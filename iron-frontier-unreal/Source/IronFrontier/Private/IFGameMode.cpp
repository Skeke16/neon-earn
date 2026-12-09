#include "IFGameMode.h"
#include "IFPlayerController.h"
#include "IFRaidCharacter.h"
#include "Engine/StaticMeshActor.h"
#include "Engine/StaticMesh.h"
#include "UObject/ConstructorHelpers.h"

AIFGameMode::AIFGameMode()
{
    PlayerControllerClass = AIFPlayerController::StaticClass();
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
    AddBlock(FVector(0, 0, -60), FVector(32, 32, 1));
    AddBlock(FVector(0, 1650, 250), FVector(32, 1, 6));
    AddBlock(FVector(0, -1650, 250), FVector(32, 1, 6));
    AddBlock(FVector(1650, 0, 250), FVector(1, 32, 6));
    AddBlock(FVector(-1650, 0, 250), FVector(1, 32, 6));

    AddBlock(FVector(450, 250, 70), FVector(3, 0.8f, 1.4f));
    AddBlock(FVector(-500, -180, 70), FVector(2.4f, 0.8f, 1.4f));
    AddBlock(FVector(150, -700, 70), FVector(0.8f, 3, 1.4f));
    AddBlock(FVector(-800, 650, 70), FVector(3, 0.8f, 1.4f));
    AddBlock(FVector(850, 850, 110), FVector(1.5f, 1.5f, 2.2f));
}
