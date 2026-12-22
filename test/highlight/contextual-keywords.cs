static class E
{
    extension(string s) { }
    // <- keyword
}

unsafe class C<T> where T : unmanaged
//                          ^ keyword
{
    delegate* unmanaged<ref readonly int, void> f;
    //        ^ keyword
    //                      ^ keyword

    ref readonly int M(int* p)
    //  ^ keyword
    {
        fixed (int* q = a) { }
        // <- keyword
        scoped Span<int> s = b;
        // <- keyword
        x = p->Length;
        //   ^ operator
        x = global::System.Math.PI;
        //        ^ punctuation.delimiter
        x = a is not null and > 1 or 0;
        //       ^ keyword
        //                ^ keyword
        //                        ^ keyword

        // The same words as names
        var scoped = 1;
        //  ^ variable
        x = unmanaged + scoped;
        //  ^ variable
        //              ^ variable
    }
}
