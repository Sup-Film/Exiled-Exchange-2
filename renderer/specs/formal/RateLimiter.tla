---------------------------- MODULE RateLimiter ----------------------------
(***************************************************************************)
(* Run from this directory with Java 11+ and tla2tools.jar v1.7.4:         *)
(*   java -cp tla2tools.jar tlc2.TLC -config RateLimiter.cfg RateLimiter   *)
(* RateLimiterBroken.cfg drops the latency padding and must fail.          *)
(*                                                                         *)
(* Promise: the server never counts more than Max requests in any Window,  *)
(* so the player is never locked out of the trade site by this app.        *)
(*                                                                         *)
(* Code covered, in renderer/src/web/price-check/trade:                    *)
(*   Send       RateLimiter.waitMulti, the check and borrow in one turn    *)
(*   Respond    common.ts _adjustRateLimits                                *)
(*   Pad        apiLatencySeconds, added to the window in the same place   *)
(* Out of scope: requests the player makes in a browser, a round trip      *)
(* longer than apiLatencySeconds, rules that change after the first reply. *)
(***************************************************************************)
EXTENDS Naturals, Sequences, FiniteSets

CONSTANTS Max, Window, Latency, Pad, ColdWindow, Requests, Horizon

VARIABLES now, sent, arrived, counted, replied, held, cold

vars == <<now, sent, arrived, counted, replied, held, cold>>

None == Horizon + 1
Ids == 1..Requests
Sent == {i \in Ids : sent[i] /= None}
Active == SelectSeq(held, LAMBDA release : release > now)
ServerCount(t) == Cardinality({i \in Ids : arrived[i] /= None /\ arrived[i] + Window > t})
Full == [n \in 1..Max |-> now + Window + Pad]

Init ==
  /\ now = 0
  /\ sent = [i \in Ids |-> None]
  /\ arrived = [i \in Ids |-> None]
  /\ counted = [i \in Ids |-> 0]
  /\ replied = {}
  /\ held = <<>>
  /\ cold = TRUE

Send ==
  \E i \in Ids \ Sent :
    /\ \A j \in Ids \ Sent : i <= j
    /\ Len(Active) < (IF cold THEN 1 ELSE Max)
    /\ sent' = [sent EXCEPT ![i] = now]
    /\ held' = Append(Active, now + (IF cold THEN ColdWindow ELSE Window + Pad))
    /\ UNCHANGED <<now, arrived, counted, replied, cold>>

Arrive ==
  \E i \in Sent :
    /\ arrived[i] = None
    /\ arrived' = [arrived EXCEPT ![i] = now]
    /\ counted' = [counted EXCEPT ![i] = ServerCount(now) + 1]
    /\ UNCHANGED <<now, sent, replied, held, cold>>

Respond ==
  \E i \in Sent \ replied :
    /\ arrived[i] /= None
    /\ replied' = replied \cup {i}
    /\ cold' = FALSE
    /\ held' = IF cold THEN SubSeq(Full, 1, counted[i]) ELSE Active
    /\ UNCHANGED <<now, sent, arrived, counted>>

Tick ==
  /\ now < Horizon
  /\ \A i \in Sent \ replied : now < sent[i] + Latency
  /\ now' = now + 1
  /\ UNCHANGED <<sent, arrived, counted, replied, held, cold>>

Next == Send \/ Arrive \/ Respond \/ Tick

Spec == Init /\ [][Next]_vars

NeverLimited == ServerCount(now) <= Max
=============================================================================
