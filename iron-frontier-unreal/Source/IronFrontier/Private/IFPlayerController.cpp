#include "IFPlayerController.h"
#include "Blueprint/UserWidget.h"
#include "Blueprint/WidgetTree.h"
#include "Components/Border.h"
#include "Components/Button.h"
#include "Components/CanvasPanel.h"
#include "Components/CanvasPanelSlot.h"
#include "Components/TextBlock.h"
#include "Components/VerticalBox.h"
#include "Components/VerticalBoxSlot.h"

namespace
{
    UTextBlock* MakeLabel(UWidgetTree* Tree, const FString& Text, int32 Size, FLinearColor Color)
    {
        UTextBlock* Label = Tree->ConstructWidget<UTextBlock>(UTextBlock::StaticClass());
        Label->SetText(FText::FromString(Text));
        FSlateFontInfo Font = Label->GetFont();
        Font.Size = Size;
        Label->SetFont(Font);
        Label->SetColorAndOpacity(FSlateColor(Color));
        return Label;
    }
}

void AIFPlayerController::BeginPlay()
{
    Super::BeginPlay();
    if (IsLocalController()) BuildMainMenu();
}

void AIFPlayerController::BuildMainMenu()
{
    MainMenuWidget = CreateWidget<UUserWidget>(this, UUserWidget::StaticClass());
    if (!MainMenuWidget) return;

    UWidgetTree* Tree = MainMenuWidget->WidgetTree;
    UCanvasPanel* Canvas = Tree->ConstructWidget<UCanvasPanel>(UCanvasPanel::StaticClass());
    Tree->RootWidget = Canvas;

    UBorder* Backdrop = Tree->ConstructWidget<UBorder>(UBorder::StaticClass());
    Backdrop->SetBrushColor(FLinearColor(0.018f, 0.028f, 0.035f, 0.98f));
    UCanvasPanelSlot* BackdropSlot = Canvas->AddChildToCanvas(Backdrop);
    BackdropSlot->SetAnchors(FAnchors(0, 0, 1, 1));
    BackdropSlot->SetOffsets(FMargin(0));

    UVerticalBox* Panel = Tree->ConstructWidget<UVerticalBox>(UVerticalBox::StaticClass());
    UCanvasPanelSlot* PanelSlot = Canvas->AddChildToCanvas(Panel);
    PanelSlot->SetAnchors(FAnchors(0.06f, 0.12f, 0.58f, 0.88f));
    PanelSlot->SetOffsets(FMargin(22));

    Panel->AddChildToVerticalBox(MakeLabel(Tree, TEXT("IRON FRONTIER"), 40, FLinearColor(0.86f, 0.94f, 0.91f)));
    Panel->AddChildToVerticalBox(MakeLabel(Tree, TEXT("BLOCK OPS  /  EXTRACTION SURVIVAL"), 15, FLinearColor(0.25f, 0.82f, 0.72f)));
    Panel->AddChildToVerticalBox(MakeLabel(Tree, TEXT("FRONTIER OUTPOST  //  DEPLOYMENT READY"), 12, FLinearColor(0.62f, 0.72f, 0.73f)));

    auto AddMenuRow = [&](const FString& Text, bool bPrimary = false) -> UButton*
    {
        UButton* Button = Tree->ConstructWidget<UButton>(UButton::StaticClass());
        Button->SetBackgroundColor(bPrimary ? FLinearColor(0.08f, 0.42f, 0.36f, 1.0f) : FLinearColor(0.07f, 0.12f, 0.14f, 0.96f));
        Button->SetBackgroundColor(FLinearColor(0.07f, 0.12f, 0.14f, 0.96f));
        UTextBlock* Label = MakeLabel(Tree, Text, bPrimary ? 22 : 17, FLinearColor::White);
        Button->AddChild(Label);
        UVerticalBoxSlot* Slot = Panel->AddChildToVerticalBox(Button);
        Slot->SetPadding(FMargin(0, 7, 0, 3));
        Slot->SetSize(FSlateChildSize(ESlateSizeRule::Automatic));
        return Button;
    };

    UButton* Deploy = AddMenuRow(TEXT("DEPLOY  —  ENTER PRACTICE RAID"), true);
    Deploy->OnClicked.AddDynamic(this, &AIFPlayerController::OnDeployClicked);
    AddMenuRow(TEXT("OPERATIONS  —  Coming soon"));
    AddMenuRow(TEXT("LOADOUT  —  Prototype equipment"));
    AddMenuRow(TEXT("STASH  —  Coming soon"));
    AddMenuRow(TEXT("WORKBENCH  —  Coming soon"));
    AddMenuRow(TEXT("SETTINGS  —  Coming soon"));

    MainMenuWidget->AddToViewport(100);
    bShowMouseCursor = true;
    SetInputMode(FInputModeUIOnly());
}

void AIFPlayerController::OnDeployClicked()
{
    if (MainMenuWidget) MainMenuWidget->RemoveFromParent();
    bShowMouseCursor = false;
    SetInputMode(FInputModeGameOnly());
}
