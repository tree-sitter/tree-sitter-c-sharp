extern alias Lib;
using System;
//    ^ module
using System.Text.Json;
//    ^ module
//           ^ module
//                ^ module
using global::System.IO;
//            ^ module
//                   ^ module
using global::System;
//            ^ module
using static System.Math;
//           ^ module
//                  ^ type
using static Helpers;
//           ^ type
using static global::Tools;
//                   ^ type
using static Lib::Utilities;
//           ^ module
//                ^ type
using Json = System.Text.Json;
//           ^ module
//                  ^ module
//                       ^ variable
using A.B.C.D.E.F.G;
//    ^ module
//      ^ module
//        ^ module
//          ^ module
//            ^ module
//              ^ module
//                ^ module

namespace Outer.Middle.Inner
//        ^ module
//              ^ module
//                     ^ module
{
    namespace A.B.C.D.E.F.G
    //        ^ module
    //          ^ module
    //                    ^ module
    {
        class C
        {
            System.Text.StringBuilder b;
            // <- variable
        }
    }
}
