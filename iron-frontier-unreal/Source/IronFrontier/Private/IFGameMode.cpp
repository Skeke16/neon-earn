#include "IFGameMode.h"
#include "IFPlayerController.h"

AIFGameMode::AIFGameMode()
{
    PlayerControllerClass = AIFPlayerController::StaticClass();
    bStartPlayersAsSpectators = false;
}
