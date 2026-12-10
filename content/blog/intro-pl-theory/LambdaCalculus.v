From Stdlib Require Import Strings.String.
Open Scope string_scope.


(**

   We start by defining the calculus of lambdas. Alonzo Church created this calculus as a way to express computations. The language surround the idea of lambdas, which are functions in programming.

   This language has _terms_. There are three sorts of terms, a variable, a lambda, and an application. A variable is a name. A lambda has a name as argument and another term as body. An application has two terms.

   Terms are _inductive_. We can build all terms by combining different terms together under the rules defined.
 *)

Inductive tm : Type :=
  | var : string -> tm
  | lambda : string -> tm -> tm
  | app : tm -> tm -> tm
.

(**
   Some terms can "evolve" into another term. We call this reduction or step.

   The first reduction is when a lambda is applied with another term, which is function calling. As we are familiar with, the body replaces occurances of the variable argument with the argument.

   In this calculus, terms may freely evolve. An application e_1 e_2 has no strict ordering that e_1 or e_2 evolve first.
 *)


(** First we define the substitution function that takes the variable to substitute #x#, the source term #t1#, the replacement term #t2# and output a replaced term *)

Fixpoint subst (x : string) (t1 : tm) (t2 : tm) : tm :=
  match t1 with
  | var y => if String.eqb x y then t2 else t1
  | lambda y t3 => if String.eqb x y then t1 else lambda y (subst x t3 t2)
  | app t3 t4 => app (subst x t3 t2) (subst x t4 t2)
  end
.

(** Rocq doesn't allow us to write reductions, but it can check if the terms belongs to a reduction. Because, if you look closely, a reduction is a relation between two terms. Therefore, the step is a property, that is true/false on given input terms. *)

Inductive step : tm -> tm -> Prop :=
  | step_lambda : forall x t1 t2,
      step (app (lambda x t1) t2) (subst x t1 t2)
  | step_app1 : forall t1 t1' t2,
      step t1 t1' ->
      step (app t1 t2) (app t1' t2)
  | step_app2 : forall t1 t2 t2',
      step t2 t2' ->
      step (app t1 t2) (app t1 t2')
.

(** We can prove that the following term reduces *)

Example test_step_1 :
  step
    (app (lambda "x" (var "x")) (var "y"))
    (var "y").
Proof.
  simpl.
  apply step_lambda.
Qed.

(** This term also reduces, in either way *)

Example test_step_2 :
  step
    (app
      (app (lambda "x" (var "x")) (var "y"))
      (app (lambda "x" (var "x")) (var "z")))
    (app
      (var "y")
      (app (lambda "x" (var "x")) (var "z"))).
Proof.
  apply step_app1.
  simpl.
  apply step_lambda.
Qed.

Example test_step_3 :
  step
    (app
      (app (lambda "x" (var "x")) (var "y"))
      (app (lambda "x" (var "x")) (var "z")))
    (app
      (app (lambda "x" (var "x")) (var "y"))
      (var "z")).
Proof.
  apply step_app2.
  simpl.
  apply step_lambda.
Qed.

(** we can try to prove multi-step reduction *)

Inductive multi_step : tm -> tm -> Prop :=
  | multi_refl : forall t,
      multi_step t t
  | multi_next : forall t1 t2 t3,
      step t1 t2 ->
      multi_step t2 t3 ->
      multi_step t1 t3
.

Example test_step_4 :
  multi_step
    (app
      (app (lambda "x" (var "x")) (var "y"))
      (app (lambda "x" (var "x")) (var "z")))
    (app (var "y") (var "z")).
Proof.
  eapply multi_next.
  - apply step_app1.
    apply step_lambda.
  - eapply multi_next.
    + apply step_app2.
      apply step_lambda.
    + apply multi_refl.
Qed.

