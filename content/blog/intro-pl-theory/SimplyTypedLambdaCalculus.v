From Stdlib Require Import Strings.String.
Open Scope string_scope.

(**
   Having determinism is a good step forward. But call-by-value lambda calculus still have bad terms, terms that cannot be reduced. To restrict this, we add types to the language.

   The purpose of types is to restrict terms into good terms, or well-typed terms. With well-typed terms, we can prove that the program always run, there is no bad terms that can stuck.

   For the purpose of this we add booleans to our language. In theory, people just use types as named, so you can have type A, B, etc.
 *)

Inductive ty : Type :=
  | ty_bool : ty
  | ty_arrow : ty -> ty -> ty
.

Inductive tm : Type :=
  | value : v -> tm
  | app : tm -> tm -> tm
  | tm_and : tm -> tm -> tm
  | tm_or : tm -> tm -> tm
  | tm_not : tm -> tm

with v : Type :=
  | var : string -> v
  | lambda : string -> ty -> tm -> v
  | ff : v
  | tt : v
.

Inductive ec : Type :=
  | hole : ec
  | app1 : ec -> tm -> ec
  | app2 : v -> ec -> ec
  | and1 : ec -> tm -> ec
  | and2 : v -> ec -> ec
  | or1 : ec -> tm -> ec
  | or2 : v -> ec -> ec
  | not1 : ec -> ec
.

Fixpoint plug (E : ec) (t : tm) : tm :=
  match E with
  | hole => t
  | app1 E' t' => app (plug E' t) t'
  | app2 v' E' => app (value v') (plug E' t)
  | and1 E' t' => tm_and (plug E' t) t'
  | and2 v' E' => tm_and (value v') (plug E' t)
  | or1 E' t' => tm_or (plug E' t) t'
  | or2 v' E' => tm_or (value v') (plug E' t)
  | not1 E' => tm_not (plug E' t)
  end
.

Fixpoint subst_v (x : string) (v1 : v) (t1 : tm) : tm :=
  match v1 with
  | var y => if String.eqb x y then t1 else value v1
  | lambda y T t2 =>
      if String.eqb x y then value v1
      else value (lambda y T (subst x t2 t1))
  | ff => value ff
  | tt => value tt
  end

with subst (x : string) (t1 : tm) (t2 : tm) : tm :=
  match t1 with
  | value v1 => subst_v x v1 t2
  | app t3 t4 => app (subst x t3 t2) (subst x t4 t2)
  | tm_and t3 t4 => tm_and (subst x t3 t2) (subst x t4 t2)
  | tm_or t3 t4 => tm_or (subst x t3 t2) (subst x t4 t2)
  | tm_not t3 => tm_not (subst x t3 t2)
  end
.

Inductive redex_step : tm -> tm -> Prop :=
  | redex_lambda : forall x T body arg,
      redex_step (app (value (lambda x T body)) (value arg))
                 (subst x body (value arg))
  | redex_and_tt : redex_step (tm_and (value tt) (value tt)) (value tt)
  | redex_and_tf : redex_step (tm_and (value tt) (value ff)) (value ff)
  | redex_and_ft : redex_step (tm_and (value ff) (value tt)) (value ff)
  | redex_and_ff : redex_step (tm_and (value ff) (value ff)) (value ff)
  | redex_or_tt : redex_step (tm_or (value tt) (value tt)) (value tt)
  | redex_or_tf : redex_step (tm_or (value tt) (value ff)) (value tt)
  | redex_or_ft : redex_step (tm_or (value ff) (value tt)) (value tt)
  | redex_or_ff : redex_step (tm_or (value ff) (value ff)) (value ff)
  | redex_not_t : redex_step (tm_not (value tt)) (value ff)
  | redex_not_f : redex_step (tm_not (value ff)) (value tt)
.

Inductive step : tm -> tm -> Prop :=
  | step_redex : forall E t1 t2,
      redex_step t1 t2 ->
      step (plug E t1) (plug E t2)
.

Inductive multi_step : tm -> tm -> Prop :=
  | multi_refl : forall t, multi_step t t
  | multi_next : forall t1 t2 t3,
      step t1 t2 -> multi_step t2 t3 -> multi_step t1 t3
.

(**
   We need a way to figure out type of any term. Because terms can have variables, so we keep a mapping of variables to their types while trying to figure out the types. This mapping is called a context.

   Again the typing judgement is a proposition between the context, term, type.
 *)

Definition context := string -> option ty.
Definition empty_context : context := fun _ => None.
Definition extend (Gamma : context) (x : string) (T : ty) : context :=
  fun y => if String.eqb x y then Some T else Gamma y.

Inductive has_type : context -> tm -> ty -> Prop :=
  | type_var : forall Gamma x T,
      Gamma x = Some T -> has_type Gamma (value (var x)) T
  | type_lambda : forall Gamma x T1 T2 body,
      has_type (extend Gamma x T1) body T2 ->
      has_type Gamma (value (lambda x T1 body)) (ty_arrow T1 T2)
  | type_app : forall Gamma t1 t2 T1 T2,
      has_type Gamma t1 (ty_arrow T1 T2) ->
      has_type Gamma t2 T1 ->
      has_type Gamma (app t1 t2) T2
  | type_tt : forall Gamma, has_type Gamma (value tt) ty_bool
  | type_ff : forall Gamma, has_type Gamma (value ff) ty_bool
  | type_and : forall Gamma t1 t2,
      has_type Gamma t1 ty_bool -> has_type Gamma t2 ty_bool ->
      has_type Gamma (tm_and t1 t2) ty_bool
  | type_or : forall Gamma t1 t2,
      has_type Gamma t1 ty_bool -> has_type Gamma t2 ty_bool ->
      has_type Gamma (tm_or t1 t2) ty_bool
  | type_not : forall Gamma t,
      has_type Gamma t ty_bool -> has_type Gamma (tm_not t) ty_bool.

Example typed_identity :
  has_type empty_context (value (lambda "x" ty_bool (value (var "x"))))
           (ty_arrow ty_bool ty_bool).
Proof.
  apply type_lambda. apply type_var. reflexivity.
Qed.

Example boolean_multi_step :
  multi_step
    (app (value (lambda "x" ty_bool (value (var "x"))))
         (tm_not (value ff)))
    (value tt).
Proof.
  eapply multi_next.
  - eapply (step_redex (app2 (lambda "x" ty_bool (value (var "x"))) hole)).
    simpl. apply redex_not_f.
  - eapply multi_next.
    + eapply (step_redex hole). simpl. apply redex_lambda.
    + apply multi_refl.
Qed.

(**
   With types, we can prove type safety theorem. Milner says that "a well-typed program cannot go wrong".

   A program is a term that has no free variables.


   Damn, writing in Rocq takes so much effort compared to pen-paper proofs.
 *)

Theorem preservation :
  forall t1 t2 tau,
  has_type empty_context t1 tau ->
  step t1 t2 ->
  has_type empty_context t2 tau
.
Proof.
Abort.

Theorem progress :
  forall t tau,
  has_type empty_context t tau ->
  (exists val, t = value val) \/ (exists t', step t t')
.
Proof.
intros t tau H.
remember empty_context as Gamma eqn:Heq.
induction H.
- left.
  exists (var x).
  reflexivity.
- left.
  exists (lambda x T1 body).
  reflexivity.
- specialize (IHhas_type1 Heq).
  specialize (IHhas_type2 Heq).
  destruct IHhas_type1 as [Hval1 | Hstep1].
  + destruct IHhas_type2 as [Hval2 | Hstep2].
Abort.
