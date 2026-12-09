#pragma once

#include "CoreMinimal.h"
#include "GameFramework/Character.h"
#include "IFContentData.h"
#include "IFArcUnit.generated.h"

UCLASS()
class IRONFRONTIER_API AIFArcUnit : public ACharacter
{
    GENERATED_BODY()

public:
    AIFArcUnit();
    UFUNCTION(BlueprintCallable, Category="ARC")
    void ConfigureFromArchetype(UIFArcArchetype* Archetype);
    UFUNCTION(BlueprintCallable, Category="ARC")
    void ReceiveRaidDamage(float Damage);

    UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category="ARC")
    EIFArcRole ArcRole = EIFArcRole::Scout;
    UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category="ARC")
    float CurrentHealth = 100.0f;
    UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category="ARC")
    float DetectionRange = 1800.0f;
    UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category="ARC")
    float AttackDamage = 10.0f;
    UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category="ARC")
    float AttackRange = 1200.0f;
    UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category="ARC")
    float AttackInterval = 1.5f;
    UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category="ARC")
    float PreferredAttackDistance = 900.0f;
    UPROPERTY(VisibleAnywhere, Category="ARC") TObjectPtr<class UStaticMeshComponent> BlockoutBody;

protected:
    virtual void BeginPlay() override;
    virtual void Tick(float DeltaSeconds) override;
    UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category="ARC")
    TObjectPtr<UIFArcArchetype> ArchetypeData;
private:
    void UpdateTargeting();
    float AttackCooldown = 0.0f;
    TWeakObjectPtr<APawn> CurrentTarget;
};
