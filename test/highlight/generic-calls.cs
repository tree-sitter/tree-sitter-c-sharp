class GenericCalls
{
    void M(Services services, object[] items)
    {
        Register<Logger>();
//      ^ function
//               ^ type
        this.Resolve<Logger>();
//           ^ function
//                   ^ type
        services.GetService<Logger>();
//      ^ variable.parameter
//               ^ function
//                          ^ type
        services?.Find<Logger, int>();
//                ^ function
//                     ^ type
//                             ^ type.builtin
        items.OfType<List<Logger>>().Select<Logger, int>(Map);
//            ^ function
//                   ^ type
//                        ^ type
//                                   ^ function
//                                                       ^ variable

        // Still types: only the name being called is a function
        new List<Logger>();
//          ^ type
//               ^ type
        Cache<Logger>.Create();
//      ^ type
//            ^ type
//                    ^ function
        Cache<Logger>.Load<int>();
//      ^ type
//                    ^ function
        Run(typeof(List<Logger>));
//      ^ function
//                 ^ type
    }
}
