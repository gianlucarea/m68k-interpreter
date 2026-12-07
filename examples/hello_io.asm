; Console I/O with TRAP #15 (Easy68K tasks)
; Asks for a number, prints it doubled.
        ORG     $1000
START:  LEA     PROMPT,A1
        MOVE.B  #14,D0          ; print string, no newline
        TRAP    #15

        MOVE.B  #4,D0           ; read number into D1.L
        TRAP    #15

        ADD.L   D1,D1           ; double it

        LEA     RESULT,A1
        MOVE.B  #14,D0
        TRAP    #15
        MOVE.B  #3,D0           ; print D1.L as signed decimal
        TRAP    #15

        MOVE.B  #9,D0           ; end of program
        TRAP    #15

PROMPT: DC.B    'Enter a number: ',0
RESULT: DC.B    'Doubled: ',0
        END     START
