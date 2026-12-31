namespace N
//        ^ definition.module
{
    class A<T>(int x) : B(x), IFoo<int>, P.Q, P.R<int>, global::S
    //    ^ definition.class
    //                  ^ reference.class
    //                        ^ reference.class
    //                                     ^ reference.class
    //                                          ^ reference.class
    //                                                          ^ reference.class
        where T : IBar, IBaz<int>, new()
        //        ^ reference.class
        //              ^ reference.class
    {
        void M()
        //   ^ definition.method
        {
            a.Foo();
            //^ reference.send
            a?.Bar();
            // ^ reference.send
            new Z();
            //  ^ reference.class
            Y y = null;
            // <- reference.class
        }
    }

    struct D : IFoo { }
    //     ^ definition.class
    //         ^ reference.class

    record E(int X) : F(X), IFoo;
    //     ^ definition.class
    //                ^ reference.class
    //                      ^ reference.class

    record M() : global::O(), IFoo;
    //     ^ definition.class
    //                   ^ reference.class

    record R() : global::T<int>();
    //     ^ definition.class
    //                   ^ reference.class

    enum G { H }
    //   ^ definition.class

    union J(int, string) : IFoo;
    //    ^ definition.class
    //                     ^ reference.class

    interface K : L { }
    //        ^ definition.interface
    //            ^ reference.interface
}

namespace A.B
//        ^ definition.module
{
    delegate Ret Del(Par p);
    //           ^ definition.class
    //       ^ reference.class
    //               ^ reference.class
    enum Color { Red, Green = 2 }
    //           ^ definition.constant
    //                ^ definition.constant
    record E1() : global::F1();
    //                    ^ reference.class
    record E2() : global::F2<int>();
    //                    ^ reference.class
    record E3() : Q.F3<int>();
    //              ^ reference.class
    union U(Case1, Q.Case2);
    //      ^ reference.class
    //               ^ reference.class
    [Attr1, Q.Attr2(1), Attr3<int>]
//   ^ reference.class
    //        ^ reference.class
    //                  ^ reference.class
    class C
    {
        C(Dep dep) { }
        // <- definition.method
        //^ reference.class
        Fld one, two;
        // <- reference.class
        //  ^ definition.field
        //       ^ definition.field
        Gen<Arg> f1;
        // <- reference.class
        //  ^ reference.class
        Q.Qual f2;
        //^ reference.class
        global::Alias f3;
        //      ^ reference.class
        Item?[] f4;
        // <- reference.class
        (Left, Right r) f5;
    //   ^ reference.class
        //     ^ reference.class
        Prop P { get; set; }
        // <- reference.class
        //   ^ definition.property
        event Handler Changed;
        //    ^ reference.class
        //            ^ definition.event
        event Handler Closed { add { } remove { } }
        //    ^ reference.class
        //            ^ definition.event
        Result IFoo.M(ref Param p)
        // <- reference.class
        //     ^ reference.interface
        //          ^ definition.method
        //                ^ reference.class
        {
            Local Fn() { }
            // <- reference.class
            //    ^ definition.function
            Call();
            // <- reference.send
            CallGen<int>();
            // <- reference.send
            nameof();
            // <- reference.send
            nameof(a, b);
            // <- reference.send
            nameof<int>();
            // <- reference.send
            a.Member<int>();
            //^ reference.send
            a?.Cond<int>();
            // ^ reference.send
            new New1<int>();
            //  ^ reference.class
            new Q.New2();
            //    ^ reference.class
            new global::New3();
            //          ^ reference.class
            new New4[1];
            //  ^ reference.class
            b = (Cast)a;
            //   ^ reference.class
            b = a as As;
            //       ^ reference.class
            b = a is Is;
            //       ^ reference.class
            b = a is Decl d;
            //       ^ reference.class
            b = a is Rec { X: 1 };
            //       ^ reference.class
            b = a is not Pat<int>;
            //           ^ reference.class
            b = typeof(Tof);
            //         ^ reference.class
            b = default(Def);
            //          ^ reference.class
            Call(out Out o);
            //       ^ reference.class
            foreach (Each e in a) { }
            //       ^ reference.class
            try { } catch (Caught e) { }
            //             ^ reference.class
        }
    }

    static class Ext
    {
        extension(Recv r) { }
        //        ^ reference.class
    }
}
