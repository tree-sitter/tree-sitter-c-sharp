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
