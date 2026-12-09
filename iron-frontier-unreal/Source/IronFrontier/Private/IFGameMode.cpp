#include "IFGameMode.h"
#include "IFPlayerController.h"
#include "IFRaidCharacter.h"

AIFGameMode::AIFGameMode()
{
    PlayerControllerClass = AIFPlayerController::StaticClass();
    DefaultPawnClass = AIFRaidCharacter::StaticClass();
    bStartPlayersAsSpectators = false;
}
