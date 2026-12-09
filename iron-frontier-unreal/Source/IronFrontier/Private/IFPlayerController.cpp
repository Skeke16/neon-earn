#include "IFPlayerController.h"
#include "Blueprint/UserWidget.h"
#include "Blueprint/WidgetTree.h"
#include "Components/Border.h"
#include "Components/Button.h"
#include "Components/CanvasPanel.h"
#include "Components/CanvasPanelSlot.h"
#include "Components/HorizontalBox.h"
#include "Components/HorizontalBoxSlot.h"
#include "Components/Spacer.h"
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
    if (IsLocalController())
    {
        BuildMainMenu();
    }
}

void AIFPlayerController::BuildMainMenu()
{
    UUserWidget* Menu = CreateWidget<UUserWidget>(this, UUserWidget::StaticClass());
    if (!Menu) return;

    UCanvasPanel* Canvas = Menu->WidgetTree->ConstructWidget<UCanvasPanel>(UCanvasPanel::StaticClass());
    Menu->WidgetTree->RootWidget = Canvas;

    UBorder* Backdrop = Menu->WidgetTree->ConstructWidget<UBorder>(UBorder::StaticClass());
    Backdrop->SetBrushColor(FLinearColor(0.025f, 0.045f, 0.055f, 1.0f));
    UCanvasPanelSlot* BackdropSlot = Canvas->AddChildToCanvas(Backdrop);
    BackdropSlot->SetAnchors(FAnchors(0, 0, 1, 1));
    BackdropSlot->SetOffsets(FMargin(0));

    UVerticalBox* Panel = Menu->WidgetTree->ConstructWidget<UVerticalBox>(UVerticalBox::StaticClass());
    UCanvasPanelSlot* PanelSlot = Canvas->AddChildToCanvas(Panel);
    PanelSlot->SetAnchors(FAnchors(0.08f, 0.10f, 0.52f, 0.90f));
    PanelSlot->SetOffsets(FMargin(18));

    UTextBlock* Title = MakeLabel(Menu->WidgetTree, TEXT("IRON FRONTIER"), 42, FLinearColor(0.82f, 0.91f, 0.88f));
    Panel->AddChildToVerticalBox(Title);

    UTextBlock* Subtitle = MakeLabel(Menu->WidgetTree, TEXT("BLOCK OPS  /  EXTRACTION SURVIVAL"), 16, FLinearColor(0.35f, 0.82f, 0.72f));
    Panel->AddChildToVerticalBox(Subtitle);

    UTextBlock* Status = MakeLabel(Menu->WidgetTree, TEXT("SAFEHOUSE  //  READY FOR DEPLOYMENT"), 13, FLinearColor(0.65f, 0.72f, 0.72f));
    Panel->AddChildToVerticalBox(Status);

    auto AddMenuRow = [&](const FString& Text)
    {
        UButton* Button = Menu->WidgetTree->ConstructWidget<UButton>(UButton::StaticClass());
        Button->SetBackgroundColor(FLinearColor(0.08f, 0.15f, 0.16f, 0.96f));
        UTextBlock* Label = MakeLabel(Menu->WidgetTree, Text, 21, FLinearColor::White);
        Button->AddChild(Label);
        UVerticalBoxSlot* Slot = Panel->AddChildToVerticalBox(Button);
        Slot->SetPadding(FMargin(0, 8, 0, 4));
        Slot->SetSize(ESlateSizeRule::Automatic);
    };

    AddMenuRow(TEXT("PLAY  —  PvE / PvPvE"));
    AddMenuRow(TEXT("OPERATIONS  —  Contracts & objectives"));
    AddMenuRow(TEXT("LOADOUT  —  Weapons & armor"));
    AddMenuRow(TEXT("STASH  —  Extracted resources"));
    AddMenuRow(TEXT("WORKBENCH  —  Craft & upgrade"));
    AddMenuRow(TEXT("SETTINGS  —  Controls & graphics"));

    Menu->AddToViewport(100);
    bShowMouseCursor = true;
    SetInputMode(FInputModeUIOnly());
}
