# A first Lex program: one provision, written as a rule a system can enforce.
# Edit it: the reading on the right updates as you type.

law "Toy data protection law"

type user
type data

# Events are things that happen in the system; predicates hold or not.
suppressable event Process
    """Data {d} of user {u} is processed"""
    d : data
    u : user

event GiveConsent
    """User {u} consents to the processing of their data"""
    u : user

internal predicate HasConsented
    """User {u} has given consent"""
    u : user

article "1"

# Once given, consent counts.
rule
    whenever
        ONCE GiveConsent(u)
    constitute
        HasConsented(u)

article "2"

# Data may only be processed with consent. The system enforces this by
# suppressing the processing (condition[0], the Process event) otherwise.
rule
    whenever
        Process(d, u)
    oblige
        HasConsented(u)
    enforceable suppressing condition[0]
