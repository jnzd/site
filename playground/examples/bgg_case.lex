# A case: facts, and a claim that Lex checks against the rules of BGG.lex
# (the Swiss Federal Supreme Court Act, Art. 82-83, written in German).
#
# An appeal (1) against a decision in public law about entry into
# Switzerland, under the law on foreign nationals. Can it go to the Federal
# Supreme Court? Run it and open "Case evaluation": the claim does not hold,
# and Lex names the exception that defeats it. Try removing the last fact.

case "Admissibility check"

include "BGG.lex"

facts
    @2 anfechtungsObjekt(1, 1)
    @2 oeffentlichesRecht(1)
    @2 gebiet(1, "Ausländerrecht")
    @2 betrifft(1, "Einreise")

show @2 zulaessig("Bundesgericht", 1)
