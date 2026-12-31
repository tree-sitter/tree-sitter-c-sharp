class Interpolated
{
    void M(int x, Point p)
    {
        var a = $"a {x} b {p.Y,3:N2} c\n";
        //      ^ string
        //       ^ string
        //        ^ string
        //          ^ punctuation.bracket
        //           ^ variable.parameter
        //            ^ punctuation.bracket
        //              ^ string
        //                 ^ variable.parameter
        //                    ^ punctuation.delimiter
        //                     ^ number
        //                       ^ string
        //                           ^ string
        //                            ^ string.escape
        //                              ^ string
        var b = $@"a {F(x)} b";
        //      ^ string
        //        ^ string
        //         ^ string
        //            ^ function
        //              ^ variable.parameter
        //                  ^ string
        //                   ^ string
        var c = $"""a {x + 1} b""";
        //      ^ string
        //       ^ string
        //          ^ string
        //             ^ variable.parameter
        //               ^ operator
        //                 ^ number
        //                    ^ string
        //                     ^ string
        var d = $"{(x > 0 ? $"in {x}" : "none")}";
        //                    ^ string
        //                        ^ variable.parameter
        //                               ^ string
    }
}
