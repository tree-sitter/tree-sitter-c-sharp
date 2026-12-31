class Constants
{
    const int Max = 1;
    //        ^ constant
    public const string First = "a", Second = "b";
    //                  ^ constant
    //                               ^ constant
    static readonly int Limit = 1;
    //                  ^ property

    enum Color { Red, [Obsolete] Green = 2 }
    //   ^ type
    //           ^ constant
    //                 ^ attribute
    //                           ^ constant

    int M(Color color, Color other)
    {
        const int Local = 2;
        //        ^ constant
        int x = Local;
        //  ^ variable
        //      ^ constant
        switch (color)
        {
            case Color.Red:
            //         ^ constant
                goto case Color.Green;
                //              ^ constant
            case Color.Green or Color.Blue:
            //         ^ constant
            //                        ^ constant
                break;
            case Shapes.Circle c:
            //          ^ variable
                break;
        }
        if (other is not Color.Red)
        //                     ^ constant
        {
            // Not a pattern, so `Red` could be anything
            color = Color.Red;
            //            ^ variable
        }
        return (color, other) switch
        {
            (Color.Red, Color.Green) => 1,
            //     ^ constant
            //                ^ constant
            _ => 2,
        };
    }
}
