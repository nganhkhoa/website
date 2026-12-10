From Stdlib Require Import Strings.String.
Open Scope string_scope.

(**
  To make lambda calculus [a little more] deterministic, we define values. Values cannot reduce anymore. Using values, terms can be reduced deterministically, choosing a term that is still reducible and reduce it until it cannot. Forcing the choice by breaking down through evaluation contexts.

 *)

Inductive tm : Type :=
  | value : v -> tm
  | app : tm -> tm -> tm

with v : Type :=
  | var : string -> v
  | lambda : string -> tm -> v
.

Inductive ec : Type :=
  | hole : ec
  | app1 : ec -> tm -> ec
  | app2 : v -> ec -> ec
.

Fixpoint plug (E : ec) (t : tm) : tm :=
  match E with
  | hole => t
  | app1 E' t' => app (plug E' t) t'
  | app2 t' E' => app (value t') (plug E' t)
  end
.

Fixpoint subst_v (x : string) (v1 : v) (t1 : tm) : tm :=
  match v1 with
  | var y => if String.eqb x y then t1 else (value v1)
  | lambda y t2 =>
      if String.eqb x y then (value v1) else (value (lambda y (subst x t2 t1)))
  end

with subst (x : string) (t1 : tm) (t2 : tm) : tm :=
  match t1 with
  | value v => subst_v x v t2
  | app t3 t4 => app (subst x t3 t2) (subst x t4 t2)
  end
.


Inductive redex_step : tm -> tm -> Prop :=
  | redex_lambda : forall x t1 (t2 : v),
      redex_step (app (value (lambda x t1)) (value t2)) (subst x t1 (value t2))
.

Inductive step : tm -> tm -> Prop :=
  | step_redex : forall E t1 t2,
      redex_step t1 t2 ->
      step (plug E t1) (plug E t2)
.

Inductive multi_step : tm -> tm -> Prop :=
  | multi_refl : forall t,
      multi_step t t
  | multi_next : forall t1 t2 t3,
      step t1 t2 ->
      multi_step t2 t3 ->
      multi_step t1 t3
.

Example test_single_step :
  step (app (value (lambda "x" (value (var "x")))) (value (var "y")))
       (value (var "y")).
Proof.
  eapply (step_redex hole).
  simpl.
  apply redex_lambda.
Qed.

Example test_multi_step :
  multi_step
    (app (value (lambda "f" (value (var "f"))))
         (app (value (lambda "x" (value (var "x")))) (value (var "y"))))
    (value (var "y")).
Proof.
  eapply multi_next.
  - eapply (step_redex (app2 (lambda "f" (value (var "f"))) hole)).
    simpl.
    apply redex_lambda.
  - eapply multi_next.
    + eapply (step_redex hole).
      simpl.
      apply redex_lambda.
    + apply multi_refl.
Qed.
